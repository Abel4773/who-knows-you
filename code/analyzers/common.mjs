// Shared helpers for the data analyzers. Everything here reads local files only.
//
// INSIGHT CARD FORMAT (what every analyzer returns, and what the avatar screen draws):
//   { source:'Spotify', title:'Top artists', type:'bars'|'line'|'list'|'fact',
//     anchor:'head'|'earL'|'earR'|'eyes'|'chest'|'handL'|'handR'|'legs'|'feet',   // where the line joins the avatar
//     say:'One sentence shown at the bottom when the card is picked.',
//     bars: data:[[label,value],...], unit
//     line: data:[24 numbers, one per hour], mark:hourIndex, markLabel
//     list: data:['item',...]
//     fact: big:'61%', small:'of everything ...' }
import { readdir, stat, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { join, relative, basename, extname } from 'node:path';
import { execFile } from 'node:child_process';

// every file under dir (skipping folders we never need), newest-first not guaranteed
export async function walk(dir, { maxDepth = 8, skip = () => false } = {}) {
  const out = [];
  async function go(d, depth) {
    let ents; try { ents = await readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = join(d, e.name);
      if (e.isDirectory()) { if (depth < maxDepth && !skip(p, e.name)) await go(p, depth + 1); }
      else if (e.isFile()) { try { const s = await stat(p); out.push({ path: p, rel: relative(dir, p).replace(/\\/g, '/'), name: e.name, size: s.size, mtime: s.mtimeMs }); } catch {} }
    }
  }
  await go(dir, 0);
  return out;
}

// Node can't hold a text over ~512 MB in one string: say so instead of failing quietly.
// shortcut: files this big are skipped, not read; stream-parse them if real exports get there
export const MAX_TEXT = 400 * 2 ** 20;
export async function readJSON(path) {
  const { size } = await stat(path);
  if (size > MAX_TEXT) throw new Error(`${basename(path)} is ${Math.round(size / 2 ** 20)} MB, too big to read: skipped`);
  let t = await readFile(path, 'utf8');
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  return JSON.parse(t);
}

// readJSON that skips a broken or oversized file (logged) instead of losing the whole source
export async function safeJSON(path) {
  try { return await readJSON(path); } catch (e) { console.warn(`[skip] ${basename(path)}: ${e.message}`); return null; }
}

// Meta exports (Instagram, Facebook) store UTF-8 text as if it were Latin-1 ("cafÃ©"): undo that.
export function fixText(s) {
  if (typeof s !== 'string' || !/[Â-ô][\u0080-¿]/.test(s)) return s;
  try { const b = Buffer.from(s, 'latin1').toString('utf8'); return b.includes('�') ? s : b; } catch { return s; }
}

// Exports usually arrive as .zip: unpack each one once (data files only) into `out` (inside the app's
// own data folder, so no hidden copies are left in folders you pick). Marked done only if tar succeeded.
export async function unpackZips(dir, out) {
  let ents; try { ents = await readdir(dir, { withFileTypes: true }); } catch { ents = []; }
  // drop unpacked copies whose zip is gone (deleted, or the source now points at another folder)
  const zips = new Set(ents.filter(e => e.isFile() && extname(e.name).toLowerCase() === '.zip').map(e => basename(e.name, extname(e.name))));
  for (const d of await readdir(out).catch(() => [])) if (!zips.has(d)) await rm(join(out, d), { recursive: true, force: true });
  for (const e of ents) {
    if (!e.isFile() || extname(e.name).toLowerCase() !== '.zip') continue;
    const zip = join(dir, e.name), s = await stat(zip), dest = join(out, basename(e.name, '.zip'));
    const mark = join(dest, '.done'), sig = `v3:${s.size}:${s.mtimeMs}`;
    try { if ((await readFile(mark, 'utf8')) === sig) continue; } catch {}
    await mkdir(dest, { recursive: true });
    // bsdtar (built into Windows 10+, macOS) reads zip; only pull out the data files, not photos/videos.
    // .js = X archive data files, .xml = Apple Health export
    const err = await new Promise(res => execFile('tar', ['-xf', zip, '-C', dest, '--include', '*.json', '--include', '*.csv', '--include', '*.js', '--include', '*.xml'], { timeout: 30 * 60e3 },
      // tar also "fails" when one of the file types isn't in the zip at all: that alone is fine
      (e, _o, stderr) => res(e && (e.killed || String(stderr).split(/\r?\n/).some(l => l && !/Not found in archive|Error exit delayed/.test(l))) ? e : null)));
    if (err) { console.warn(`[unzip] ${e.name} did not unpack fully (${err.killed ? 'took too long' : err.message.split('\n')[0]}): will retry next time`); continue; }
    await writeFile(mark, sig);
  }
}

export const tally = () => new Map();
export const add = (m, k, v = 1) => { if (k == null || k === '') return; m.set(k, (m.get(k) || 0) + v); };
export const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

// hour-of-day histogram in this computer's local time
export function hours() { return new Array(24).fill(0); }
export const hourLabel = h => h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`;
export const peakOf = a => a.reduce((b, v, i) => v > a[b] ? i : b, 0);
export const fmt = n => Math.round(n).toLocaleString('en-US');
export const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
export const title = s => s.replace(/\b\w/g, c => c.toUpperCase());

// CSV (Netflix, YouTube subscriptions): quoted fields, commas/newlines inside quotes, BOM.
// Returns rows as objects keyed by lower-cased header names.
export async function readCSV(path, { headerHas } = {}) {
  let t = await readFile(path, 'utf8');
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  // some exports put notes above the header (LinkedIn Connections.csv): start at the row holding `headerHas`
  if (headerHas) { const i = rows.findIndex(r => r.some(c => c.trim().toLowerCase() === headerHas)); if (i > 0) rows.splice(0, i); }
  const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// X archive files: "window.YTD.tweets.part0 = [ ... ]"
export async function readYTD(path) {
  const t = await readFile(path, 'utf8'), i = t.indexOf('=');
  return JSON.parse(i >= 0 && i < 200 ? t.slice(i + 1) : t);
}

// One date reader for every export: epoch seconds or ms, "2024-01-05 21:32:11 +0000 UTC",
// "2024/01/05 21:32:11 UTC", ISO with or without zone (no zone = UTC), "Tue Mar 19 14:05:17 +0000 2019".
export function when(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' || /^\d{9,13}$/.test(v)) { const n = +v, d = new Date(n < 1e12 ? n * 1000 : n); return isNaN(d) || n <= 0 ? null : d; }
  const s = String(v).trim().replace(/\s+UTC$/, '');
  const m = s.match(/^(\d{4})[-/](\d\d)[-/](\d\d)[ T](\d\d:\d\d(?::\d\d(?:\.\d+)?)?)\s*(Z|[+-]\d\d:?\d\d)?$/);
  if (m) {
    const z = !m[5] ? 'Z' : m[5] === 'Z' ? 'Z' : m[5].replace(/^([+-]\d\d):?(\d\d)$/, '$1:$2');
    const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}${z}`); return isNaN(d) || d.getFullYear() < 1990 ? null : d;
  }
  const d = new Date(s); return isNaN(d) || d.getFullYear() < 1990 ? null : d;
}

// Read a big text file a line at a time (Apple Health export.xml can be gigabytes).
export async function eachLine(path, fn) {
  const { createReadStream } = await import('node:fs');
  const { createInterface } = await import('node:readline');
  const rl = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) fn(line);
}

// share of a 24-hour histogram between midnight and 4 AM
export const afterMidnightShare = h => { const t = h.reduce((a, b) => a + b, 0); return t ? Math.round(100 * h.slice(0, 4).reduce((a, b) => a + b, 0) / t) : 0; };
// first array found in a JSON value (exports wrap lists in {"something_v2": [...]})
export const firstArray = j => Array.isArray(j) ? j : (j && typeof j === 'object' ? Object.values(j).find(Array.isArray) || [] : []);