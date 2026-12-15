// LinkedIn analyzer: reads the "Get a copy of your data" zip of CSV files.
//   Ad_Targeting.csv          the details advertisers can target you by (values packed with ";")
//   Inferences_about_you.csv  what LinkedIn guessed
//   Connections.csv           when you connected (names are not shown)
//   Job Applications.csv, SearchQueries.csv
// Messages are never read.
import { readCSV, tally, add, top, fmt, pct, when } from './common.mjs';

const FILES = /^(ad_targeting|inferences_about_you|connections|profile|positions|searchqueries|job applications(_\d+)?|skills)\.csv$/i;
const SKIP_TARGET = /locale|names?$|schools|follower/i;

export default {
  id: 'linkedin',
  name: 'LinkedIn',
  color: '#5aa9e6',
  how: 'LinkedIn: Me > Settings & Privacy > Data privacy > Get a copy of your data. Pick "Download larger data archive". Drop the zip here.',
  accepts: f => FILES.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;
    const rows = async (re, opt) => { const out = []; for (const f of files.filter(f => re.test(f.name))) { try { out.push(...await readCSV(f.path, opt)); } catch {} } return out; };

    // ---- how advertisers can pick you out
    const tgt = (await rows(/^ad_targeting\.csv$/i))[0] || {}, decided = [], targeting = [];
    for (const [k, v] of Object.entries(tgt)) {
      const vals = v.split(';').map(s => s.trim()).filter(Boolean); if (!vals.length) continue;
      records += vals.length;
      if (!SKIP_TARGET.test(k)) decided.push(...vals);
      targeting.push([k, vals]);
    }
    if (targeting.length) {
      const show = ['member traits', 'job seniorities', 'member age', 'member gender', 'member interests', 'years of experience']
        .map(k => targeting.find(([h]) => h === k)).filter(Boolean).map(([h, v]) => `${h.replace(/^member /, '').replace(/^job /, '').replace(/^\w/, c => c.toUpperCase())}: ${v.slice(0, 3).join(', ')}`);
      const traits = targeting.find(([h]) => /traits/.test(h))?.[1] || [];
      cards.push({ title: 'How LinkedIn sells you', type: 'list', anchor: 'head', data: (show.length ? show : targeting.map(([h, v]) => `${h}: ${v[0]}`)).slice(0, 4),
        say: `Advertisers can target you on LinkedIn by ${targeting.length} kinds of detail${traits.length ? `, including that you're a "${traits[0]}"` : ''}.` });
    }
    const inf = await rows(/^inferences_about_you\.csv$/i), guesses = [];
    for (const r of inf) { const v = r.inference || r.value || ''; const ty = r['type of inference'] || r.category || ''; if (v) { guesses.push(`${ty || 'Guess'}: ${v}`); decided.push(`${ty} ${v}`.trim()); records++; } }
    if (guesses.length) cards.push({ title: 'LinkedIn\'s guesses', type: 'list', anchor: 'eyes', data: guesses.slice(0, 4),
      say: `LinkedIn made ${guesses.length} guesses about you, like "${guesses[0]}".` });

    // ---- job hunting
    const apps = await rows(/^job applications(_\d+)?\.csv$/i), appT = [], companies = tally();
    let late = 0;
    for (const r of apps) {
      const t = liDate(r['application date']); add(companies, r['company name']);
      if (t) { appT.push(+t); if (t.getHours() < 4) late++; } records++;
    }
    if (apps.length) {
      cards.push({ title: 'Your job hunt', type: 'fact', anchor: 'handR', big: fmt(apps.length),
        small: late ? `applications; ${fmt(late)} sent between midnight and 4 AM.` : `applications to ${fmt(companies.size)} companies.`,
        say: `You applied for ${fmt(apps.length)} jobs through LinkedIn${late ? `, ${fmt(late)} of them after midnight` : ''}. LinkedIn keeps every one.` });
      if (late >= 3) bio.push('Applies for jobs at 2 AM.');
    }
    const qs = await rows(/^searchqueries\.csv$/i), q = tally(), qT = [];
    for (const r of qs) { add(q, (r['search query'] || '').toLowerCase().trim()); const t = when(r.time); if (t) qT.push(+t); records++; }
    if (q.size >= 3) cards.push({ title: 'What you search on LinkedIn', type: 'list', anchor: 'earL', data: top(q, 4).map(([k, n]) => `${k} (${fmt(n)})`),
      say: `You've searched LinkedIn ${fmt(qs.length)} times. Top search: "${top(q, 1)[0][0]}".` });

    // ---- your network over time (no names)
    const con = await rows(/^connections\.csv$/i, { headerHas: 'first name' }), byYear = tally();
    for (const r of con) { const t = when(r['connected on']); if (t) add(byYear, String(t.getFullYear())); records++; }
    if (con.length) {
      const yrs = [...byYear].sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-5), best = top(byYear, 1)[0];
      cards.push({ title: 'Your network by year', type: 'bars', anchor: 'feet', unit: 'connections', data: yrs,
        say: `You have ${fmt(con.length)} connections${best ? `; you added the most in ${best[0]} (${fmt(best[1])})` : ''}.` });
    }

    const extra = { events: { LinkedIn: [...appT, ...qT] }, decided, advertisers: [], attention: {} };
    return { records, cards, bio, extra };
  },
};

// Job Applications.csv uses "11/3/24, 9:15 PM" (month/day/2-digit year); other files use ISO-like dates
function liDate(s) {
  const m = String(s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d\d)\s*(AM|PM)?/i);
  if (!m) return when(s);
  let h = +m[4]; if (m[6]) h = (h % 12) + (/pm/i.test(m[6]) ? 12 : 0);
  const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
  const d = new Date(Date.UTC(y, +m[1] - 1, +m[2], h, +m[5])); return isNaN(d) ? null : d;
}
