// Local server for the avatar app. Runs on this computer only (127.0.0.1); nothing goes online.
//  - serves the editor page, the face/hair models and the WebAssembly runtime
//  - runs the data analyzers (one per source) over the exports you downloaded, and hands the
//    avatar screen a list of insight cards:  GET /api/insights
//  - remembers a custom export folder per source:  POST /api/sources/:id/pick  (folder dialog)
//                                                   POST /api/sources/:id/folder {path|null}
// Adding a source = drop a new file in analyzers/ and list it in ANALYZERS below.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { extname, join, normalize, sep, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec, execFile } from 'node:child_process';
import { walk, unpackZips } from './analyzers/common.mjs';
import spotify from './analyzers/spotify.mjs';
import instagram from './analyzers/instagram.mjs';
import hinge from './analyzers/hinge.mjs';
import youtube from './analyzers/youtube.mjs';
import netflix from './analyzers/netflix.mjs';
import x from './analyzers/x.mjs';
import facebook from './analyzers/facebook.mjs';
import linkedin from './analyzers/linkedin.mjs';
import snapchat from './analyzers/snapchat.mjs';
import google from './analyzers/google.mjs';
import uber from './analyzers/uber.mjs';
import apple from './analyzers/apple.mjs';
import { linkCards } from './analyzers/links.mjs';

const ANALYZERS = [spotify, instagram, hinge, youtube, netflix, x, facebook, linkedin, snapchat, google, uber, apple];

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const DATA = join(ROOT, 'data');                    // drop-in folders: data/spotify, data/instagram, ...
const CONFIG = join(DATA, 'sources.json');          // custom folders picked in the app
const PORT = Number(process.env.PORT) || 5178;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.tflite': 'application/octet-stream',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.css': 'text/css',
};
// The page may only load from and talk to this computer: any attempt to reach the internet is blocked by the browser.
const CSP = [
  "default-src 'self' blob: data:",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
].join('; ');

// ---------- sources & folders ----------
async function loadConfig() { try { return JSON.parse(await readFile(CONFIG, 'utf8')); } catch { return {}; } }
async function saveConfig(c) { await mkdir(DATA, { recursive: true }); await writeFile(CONFIG, JSON.stringify(c, null, 2)); }
const dropIn = a => join(DATA, a.id);
async function folderFor(a) { const c = await loadConfig(); return c[a.id]?.folder || dropIn(a); }
async function isDir(p) { try { return (await stat(p)).isDirectory(); } catch { return false; } }

const cache = new Map();   // id -> {sig, result}
// what the loading screen shows: how many apps are done, which one is being read (names and counts only)
let progress = { done: 0, total: ANALYZERS.length, reading: [], finished: [], records: 0, busy: false };
async function runSource(a, refresh) {
  const p = progress; p.reading.push(a.name);
  try { const r = await readSource(a, refresh); p.records += r.records || 0; return r; }
  finally { p.done++; p.reading = p.reading.filter(n => n !== a.name); p.finished.push(a.name); }
}
async function readSource(a, refresh) {
  const cfg = await loadConfig(), folder = cfg[a.id]?.folder || dropIn(a), custom = !!cfg[a.id]?.folder;
  const base = { id: a.id, name: a.name, color: a.color, how: a.how, folder, custom, dropIn: dropIn(a) };
  if (!(await isDir(folder))) return { ...base, status: custom ? 'missing' : 'empty', message: custom ? 'That folder is gone' : 'No export yet', records: 0, cards: [], bio: [] };
  const unz = join(DATA, '.unzipped', a.id);
  await unpackZips(folder, unz);
  // old versions unpacked into a hidden ".unzipped" beside the zips: skip those copies
  const skip = (p, n) => n === 'node_modules' || n === '.unzipped';
  const files = [...await walk(folder, { skip }), ...(await walk(unz)).map(f => ({ ...f, rel: '.unzipped/' + f.rel }))].filter(a.accepts);
  if (!files.length) return { ...base, status: 'empty', message: 'No export files found here', records: 0, cards: [], bio: [] };
  const sig = files.map(f => `${f.rel}:${f.size}:${f.mtime}`).join('|');
  let hit = cache.get(a.id);
  if (refresh || !hit || hit.sig !== sig || hit.folder !== folder) {
    const t0 = Date.now();
    try { hit = { sig, folder, result: await a.analyze(files), ms: Date.now() - t0 }; }
    catch (e) { console.error(`[${a.id}]`, e); return { ...base, status: 'error', message: 'Could not read this export', records: 0, cards: [], bio: [] }; }
    cache.set(a.id, hit);
    console.log(`[${a.id}] ${files.length} files, ${hit.result.records} records, ${hit.result.cards.length} insights in ${hit.ms} ms`);
  }
  const r = hit.result;
  return { ...base, status: r.cards.length ? 'ready' : 'empty', message: r.cards.length ? `${r.cards.length} insights` : 'Nothing usable found in these files',
    files: files.length, records: r.records, cards: r.cards.map(c => ({ ...c, source: a.name, color: a.color })), bio: r.bio, extra: r.extra };
}

async function insights(refresh) {
  progress = { done: 0, total: ANALYZERS.length, reading: [], finished: [], records: 0, busy: true };
  const all = await Promise.all(ANALYZERS.map(a => runSource(a, refresh))).finally(() => { progress.busy = false; });
  // cross-app cards, from what the analyzers shared (timestamps, labels): computed here, raw data never sent
  let linked = [];
  try { linked = linkCards(all.filter(s => s.status === 'ready')); } catch (e) { console.error('[links]', e); }
  // interleave sources so every screen shows a mix, cross-app cards leading
  const lanes = [linked, ...all.map(s => s.cards)], cards = [], max = Math.max(0, ...lanes.map(l => l.length));
  for (let i = 0; i < max; i++) for (const l of lanes) if (l[i]) cards.push(l[i]);
  return { sources: all.map(({ cards, bio, extra, ...s }) => s), cards, bio: all.flatMap(s => s.bio),
           records: all.reduce((n, s) => n + s.records, 0) };
}

// native "choose folder" dialog (Windows); other systems type a path instead
function pickFolder(name) {
  if (process.platform !== 'win32') return Promise.resolve({ unsupported: true });
  const ps = `Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.Form -Property @{TopMost=$true}; ` +
    `$d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Choose the folder (or unzipped download) with your ${name} data'; ` +
    `if($d.ShowDialog($f) -eq 'OK'){ [Console]::Out.Write($d.SelectedPath) }`;
  return new Promise(res => execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], { windowsHide: true, timeout: 10 * 60e3 },
    (err, out) => res(out && out.trim() ? { folder: out.trim() } : { cancelled: true })));
}

// ---------- http ----------
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP }); res.end(JSON.stringify(obj)); };
const body = req => new Promise(r => { let s = ''; req.on('data', d => { s += d; if (s.length > 1e5) { req.destroy(); r({}); } }); req.on('end', () => { try { r(JSON.parse(s || '{}')); } catch { r({}); } }); });

async function api(req, res, path) {
  // only our own page may call the API: blocks other websites (they can't send this header) and DNS-rebinding tricks
  if (req.headers['x-avatar'] !== '1') return send(res, 403, { error: 'forbidden' });
  const q = new URL(req.url, 'http://x').searchParams;
  if (req.method === 'GET' && path === '/api/insights') return send(res, 200, await insights(q.has('refresh')));
  if (req.method === 'GET' && path === '/api/progress') return send(res, 200, progress);
  const m = path.match(/^\/api\/sources\/(\w+)\/(pick|folder)$/);
  const a = m && ANALYZERS.find(x => x.id === m[1]);
  if (req.method === 'POST' && a) {
    const cfg = await loadConfig();
    let folder;
    if (m[2] === 'pick') {
      const r = await pickFolder(a.name);
      if (r.unsupported) return send(res, 501, { error: 'no folder dialog on this system' });
      if (r.cancelled) return send(res, 200, { cancelled: true });
      folder = r.folder;
    } else {
      const b = await body(req);
      folder = b.path ? resolve(String(b.path)) : null;
    }
    if (folder && !(await isDir(folder))) return send(res, 400, { error: 'That folder does not exist' });
    if (folder) cfg[a.id] = { folder }; else delete cfg[a.id];
    await saveConfig(cfg); cache.delete(a.id);
    return send(res, 200, { ok: true, folder: folder || dropIn(a) });
  }
  send(res, 404, { error: 'not found' });
}

const REAL_ROOT = (realpathSync.native(ROOT).replace(/[\\/]$/, '') + sep).toLowerCase();
const PRIVATE = ['data', 'analyzers', 'samples', 'serve.mjs', 'test.mjs'].map(n => REAL_ROOT + n + sep);
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
createServer(async (req, res) => {
  if (!HOSTS.has(req.headers.host)) { res.writeHead(403).end(); return; }
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.startsWith('/api/')) { try { await api(req, res, path); } catch (e) { console.error(e); send(res, 500, { error: 'server error' }); } return; }
  try {
    // ask the OS for the file's real, full path: Windows also opens "DATA", "data.", "ANALYZ~1" or "x::$DATA" as the same file
    const file = realpathSync.native(normalize(join(ROOT, path === '/' ? 'index.html' : path)));
    const low = (file + sep).toLowerCase();
    // only files in the app folder; your exports and the server code never
    if (!low.startsWith(REAL_ROOT) || PRIVATE.some(p => low.startsWith(p))) { res.writeHead(404).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP });
    res.end(data);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(PORT, '127.0.0.1', async () => {
  for (const a of ANALYZERS) await mkdir(dropIn(a), { recursive: true });
  const url = `http://127.0.0.1:${PORT}/`;
  console.log(`Avatar app running at ${url}  (close this window to stop)`);
  console.log(`Drop your data exports in: ${DATA}`);
  if (process.argv.includes('--open')) exec(process.platform === 'win32' ? `start "" ${url}` : `open ${url}`);
});
