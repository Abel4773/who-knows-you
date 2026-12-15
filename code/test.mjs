// Checks for the parts that are easy to break quietly. Run:  node test.mjs
// Uses only the sample data in samples/recent, copied to a temp folder (your own data is never touched).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const imp = p => import(pathToFileURL(join(ROOT, 'analyzers', p)).href);
const { when, readCSV, safeJSON, unpackZips, walk } = await imp('common.mjs');
const { linkCards } = await imp('links.mjs');
const TMP = fs.mkdtempSync(join(os.tmpdir(), 'avatar-test-'));
let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log('ok   ', name); } catch (e) { failed++; console.log('FAIL ', name, '\n     ', e.message); } };

// ---- dates: every export writes them differently; a slip here moves every "late night" card by hours
await check('dates: all formats land on the same moment', () => {
  const at = '2024-01-05T21:32:11.000Z';
  for (const v of [1704490331, '1704490331', 1704490331000, '2024-01-05 21:32:11 +0000 UTC', '2024/01/05 21:32:11 UTC',
                   '2024-01-05T21:32:11Z', '2024-01-05T21:32:11', '2024-01-05 21:32:11', '2024-01-05T22:32:11+01:00', 'Fri Jan 05 21:32:11 +0000 2024'])
    assert.equal(when(v)?.toISOString(), at, `when(${JSON.stringify(v)})`);
  for (const v of [null, '', 0, 'not a date', '1970-01-01 00:00:00']) assert.equal(when(v), null, `when(${JSON.stringify(v)})`);
});

// ---- CSV: quotes, commas and line breaks inside fields, BOM, notes above the header
await check('CSV: quoted fields and notes above the header', async () => {
  const p = join(TMP, 't.csv');
  fs.writeFileSync(p, '﻿Notes: hello\r\n\r\nFirst Name,Company\r\n"Ann","Big, ""Co""\nLtd"\r\nBo,X');
  assert.deepEqual(await readCSV(p, { headerHas: 'first name' }), [{ 'first name': 'Ann', company: 'Big, "Co"\nLtd' }, { 'first name': 'Bo', company: 'X' }]);
});

// ---- a broken file is skipped, not fatal
await check('broken JSON is skipped', async () => {
  const p = join(TMP, 'bad.json'); fs.writeFileSync(p, '{"oops":');
  const warn = console.warn; console.warn = () => {};
  try { assert.equal(await safeJSON(p), null); } finally { console.warn = warn; }
});

// ---- a zip that fails to unpack is not marked done, so it is retried
await check('failed unzip is retried', async () => {
  const dir = join(TMP, 'zips'), out = join(TMP, 'zips-out'); fs.mkdirSync(dir);
  fs.writeFileSync(join(dir, 'broken.zip'), 'this is not a zip');
  const warn = console.warn; console.warn = () => {};
  try { await unpackZips(dir, out); } finally { console.warn = warn; }
  assert.equal(fs.existsSync(join(out, 'broken', '.done')), false);
});

// ---- switching folders or deleting a zip must not leave its old data in the analysis
await check('unpacked copies of removed zips are dropped', async () => {
  const a = join(TMP, 'folderA'), b = join(TMP, 'folderB'), out = join(TMP, 'prune-out');
  fs.cpSync(join(ROOT, 'samples', 'recent', 'uber'), a, { recursive: true }); fs.mkdirSync(b);
  await unpackZips(a, out);
  assert.ok(fs.readdirSync(out).length > 0, 'nothing unpacked from folder A');
  await unpackZips(b, out);
  assert.deepEqual(fs.readdirSync(out), []);
});

// ---- every analyzer still finds its cards in the sample exports, and the cross-app step still links them
const MIN = { spotify: 9, instagram: 7, hinge: 9, youtube: 9, netflix: 7, x: 8, facebook: 8, linkedin: 5, snapchat: 6, google: 6, uber: 5, apple: 5 };
const ready = [];
for (const [id, min] of Object.entries(MIN)) {
  await check(`${id}: at least ${min} cards from the samples`, async () => {
    const dir = join(TMP, id), out = join(TMP, '.unzipped', id);
    fs.cpSync(join(ROOT, 'samples', 'recent', id), dir, { recursive: true });
    await unpackZips(dir, out);
    const A = (await imp(id + '.mjs')).default;
    const r = await A.analyze([...await walk(dir), ...await walk(out)].filter(A.accepts));
    const titles = r.cards.map(c => c.title);
    assert.ok(titles.length >= min, `got ${titles.length}: ${titles.join(', ')}`);
    assert.equal(new Set(titles).size, titles.length, `same card twice: ${titles.join(', ')}`);
    ready.push({ name: A.name, status: 'ready', extra: r.extra });
  });
}
await check('across apps: the linked cards appear', () => {
  const titles = linkCards(ready).map(c => c.title);
  for (const t of ['Trips your apps noticed', 'Life events in your data', 'What late nights cost'])
    assert.ok(titles.includes(t), `missing "${t}" in: ${titles.join(', ')}`);
});

fs.rmSync(TMP, { recursive: true, force: true });
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exitCode = failed ? 1 : 0;
