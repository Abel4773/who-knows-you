// Netflix analyzer. Two kinds of export are understood:
//  1. Account > Viewing activity > "Download all": a small CSV with Title, Date (one row per episode/film).
//  2. The full personal-data request (Account > Security & privacy > Get a copy of your data):
//     ViewingActivity.csv with Profile Name, Start Time, Duration, Attributes, Title,
//     Supplemental Video Type, Device Type, ...
// Netflix's column names aren't officially documented, so columns are looked up by name and every
// card only appears when its columns exist. Trailers and previews are skipped.
import { readCSV, tally, add, top, hours, hourLabel, peakOf, fmt, pct } from './common.mjs';

export default {
  id: 'netflix',
  name: 'Netflix',
  color: '#ffb02e',
  how: 'Quick: netflix.com > Account > Profiles > Viewing activity > Download all. Full: Account > Security & privacy > Personal information > request a copy (a zip, takes a few days).',
  accepts: f => /\.csv$/i.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    // find viewing-history files by their columns; prefer the detailed one
    let rows = [], detailed = false;
    for (const f of files) {
      let r; try { r = await readCSV(f.path); } catch { continue; }
      if (!r.length || !('title' in r[0])) continue;
      const hasStart = 'start time' in r[0];
      if (!hasStart && !('date' in r[0])) continue;
      if (hasStart && !detailed) { rows = []; detailed = true; }
      if (hasStart === detailed) rows.push(...r);
    }
    if (!rows.length) return { records: 0, cards, bio };
    const records = rows.length;

    // several people share a Netflix account: read the profile with the most viewing
    let profiles = [];
    if (detailed && 'profile name' in rows[0]) {
      const p = tally(); for (const r of rows) add(p, r['profile name']);
      profiles = top(p, 99);
      if (profiles.length > 1) rows = rows.filter(r => r['profile name'] === profiles[0][0]);
    }
    if ('supplemental video type' in rows[0]) rows = rows.filter(r => !r['supplemental video type']);
    const dmy = !detailed && rows.some(r => /^(1[3-9]|2\d|3[01])\/\d/.test(r.date));   // "25/12/24" means day first

    const show = tally(), showEps = new Map(), hr = hours(), dayShow = tally(), byDay = tally(), epDays = new Map(), times = [], places = [];
    let secs = 0, auto = 0, haveAttr = 'attributes' in rows[0], haveDur = 'duration' in rows[0];
    for (const r of rows) {
      const { name, series } = split(r.title);
      const t = detailed ? utc(r['start time']) : date(r.date, dmy);
      const s = haveDur ? dur(r.duration) : 0;
      if (haveDur && s < 60) continue;                       // a few seconds = a preview that autoplayed
      secs += s;
      add(show, name, haveDur ? s / 3600 : 1);
      if (series) { if (!showEps.has(name)) showEps.set(name, new Set()); showEps.get(name).add(r.title); }
      if (t) {
        if (detailed) { hr[t.getHours()]++; times.push(+t); const cc = (r.country || '').match(/^[A-Z]{2}\b/); if (cc) places.push([+t, cc[0]]); }
        const d = `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`;
        if (series) add(dayShow, d + '|' + name);
        add(byDay, d);
        // the same episode or film on different days = a rewatch
        if (!epDays.has(r.title)) epDays.set(r.title, new Set()); epDays.get(r.title).add(d);
      }
      if (haveAttr && /autoplay/i.test(r.attributes || '')) auto++;
    }
    const views = [...byDay.values()].reduce((a, b) => a + b, 0);

    const ts = top(show, 5).map(([k, v]) => [k, haveDur ? Math.round(v * 10) / 10 : v]);
    if (ts.length) {
      cards.push({ title: 'What you watch most', type: 'bars', anchor: 'eyes', unit: haveDur ? 'hours' : 'views', data: ts,
        say: haveDur ? `You've spent ${fmt(ts[0][1])} hours on ${ts[0][0]}. More than anything else.` : `${ts[0][0]} tops your list: ${fmt(ts[0][1])} episodes or plays.` });
      bio.push(`Netflix: ${ts[0][0]}.`);
    }
    if (haveAttr && views) {
      cards.push({ title: 'Netflix chose for you', type: 'fact', anchor: 'head', big: `${pct(auto, views)}%`,
        small: 'of what you watched started by autoplay, not by you.',
        say: `${pct(auto, views)}% of your Netflix viewing started on autoplay: Netflix picked what came next.` });
    }
    if (detailed && views >= 20) {
      const pk = peakOf(hr), late = pct(hr.slice(23).concat(hr.slice(0, 4)).reduce((a, b) => a + b, 0), views);
      cards.push({ title: 'When you watch Netflix', type: 'line', anchor: 'head', data: hr, mark: pk, markLabel: hourLabel(pk),
        say: `Your Netflix peaks at ${hourLabel(pk)}.${late >= 15 ? ` ${late}% starts after 11 PM.` : ''}` });
    }
    const binge = top(dayShow, 1)[0];
    if (binge && binge[1] >= 4) {
      const [d, name] = binge[0].split('|'), [y, m, dd] = d.split('-').map(Number);
      const when = new Date(y, m - 1, dd).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      cards.push({ title: 'Biggest binge', type: 'fact', anchor: 'legs', big: fmt(binge[1]), small: `episodes of ${name} in one day.`,
        say: `On ${when} you watched ${fmt(binge[1])} episodes of ${name} in one day.` });
      if (binge[1] >= 6) bio.push('Binge watcher.');
    }
    const quit = [...showEps.entries()].filter(([, eps]) => eps.size <= 2).map(([n]) => n);
    if (quit.length >= 3) {
      cards.push({ title: 'Shows you gave up on', type: 'list', anchor: 'handR', data: quit.slice(-4).reverse(),
        say: `You started ${fmt(quit.length)} shows and stopped after one or two episodes.` });
    }
    if (haveDur && secs) {
      const h = secs / 3600;
      cards.push({ title: 'Time on Netflix', type: 'fact', anchor: 'eyes', big: `${fmt(h)} h`,
        small: `that's ${fmt(h / 24)} full days${profiles.length > 1 ? ` (your profile only, of ${profiles.length})` : ''}.`,
        say: `Netflix has logged ${fmt(h)} hours of your viewing: ${fmt(h / 24)} full days.` });
    }
    // comfort viewing: shows and films you watch again
    const re = tally();
    for (const [title, days] of epDays) if (days.size >= 2) add(re, split(title).name, days.size - 1);
    const comfort = top(re, 4);
    if (comfort.length) {
      cards.push({ title: 'Comfort rewatches', type: 'list', anchor: 'chest', data: comfort.map(([n, k]) => `${n} (${fmt(k)} rewatches)`),
        say: `You keep going back to ${comfort[0][0]}: ${fmt(comfort[0][1])} rewatched episodes or plays.` });
      if (comfort[0][1] >= 5) bio.push('Has comfort shows.');
    }
    // shared with the cross-app step in links.mjs (never sent to the page)
    const extra = { events: { Netflix: times }, decided: [], places, attention: { hours: haveDur ? secs / 3600 : null,
      chosen: haveAttr && views ? pct(auto, views) : null, chosenWhat: 'started by autoplay' } };
    return { records, cards, bio, extra };
  },
};

// "Show: Season 2: Episode Name" -> show "Show"; films have no season/episode part
function split(t = '') {
  const parts = t.split(': ');
  const series = parts.length >= 3 || /\b(season|series|episode|chapter|part|volume|limited series)\b/i.test(parts.slice(1).join(' '));
  return { name: series ? parts[0] : t, series };
}
function dur(s = '') { const p = s.split(':').map(Number); return p.length === 3 && p.every(n => !isNaN(n)) ? p[0] * 3600 + p[1] * 60 + p[2] : 0; }
// full export: "2024-05-01 21:32:11" in UTC
function utc(s = '') { const d = new Date(s.trim().replace(' ', 'T') + (/[zZ]$/.test(s) ? '' : 'Z')); return isNaN(d) ? null : d; }
// quick export: "5/1/24" (US) or "01/05/2024" (day first); ISO also accepted
function date(s = '', dmy) {
  if (/^\d{4}-\d\d-\d\d/.test(s)) { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); }
  const p = s.split(/[\/.\-]/).map(Number); if (p.length !== 3 || p.some(isNaN)) return null;
  let [a, b, y] = p; if (y < 100) y += 2000;
  const d = dmy ? new Date(y, b - 1, a) : new Date(y, a - 1, b); return isNaN(d) ? null : d;
}
