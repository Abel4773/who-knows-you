// YouTube analyzer: reads Google Takeout's YouTube export in JSON format.
//   watch-history.json  - [{header, title:'Watched <video>', titleUrl, subtitles:[{name:<channel>, url}], time, details?}]
//   search-history.json - [{header, title:'Searched for <query>', time}]
//   subscriptions.csv   - one row per channel you subscribe to
// Files are found by name anywhere in the export. Ads appear in watch history with a
// "details" entry that mentions Google Ads.
import { safeJSON, readCSV, tally, add, top, hours, hourLabel, peakOf, fmt, pct } from './common.mjs';

export default {
  id: 'youtube',
  name: 'YouTube',
  color: '#ff5a52',
  how: 'takeout.google.com > Deselect all > tick YouTube and YouTube Music > "Multiple formats": set history to JSON > Next step > Create export. Download the zip.',
  accepts: f => /^(watch-history|search-history)\.json$/i.test(f.name) || /^subscriptions\.csv$/i.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;
    const W = [], S = [];
    for (const f of files) {
      if (/^watch-history\.json$/i.test(f.name)) W.push(...arrayOf(await safe(f)));
      else if (/^search-history\.json$/i.test(f.name)) S.push(...arrayOf(await safe(f)));
    }
    // the title prefix ("Watched ", or its translation) is the same word on every entry
    const pre = prefix(W), spre = prefix(S);

    const ch = tally(), hr = hours(), day = tally(), adTitles = tally(), times = [];
    let videos = 0, ads = 0, music = 0;
    for (const e of W) {
      if (!e || typeof e !== 'object') continue;
      records++;
      const t = e.time ? new Date(e.time) : null, ok = t && !isNaN(t);
      if (isAd(e)) { ads++; add(adTitles, strip(e.title, pre)); continue; }
      if (/music/i.test(e.header || '')) { music++; continue; }
      videos++;
      const c = e.subtitles?.[0]?.name;
      if (c) add(ch, c);
      if (ok) { hr[t.getHours()]++; add(day, localDay(t)); times.push(+t); }
    }
    const searches = tally(), searchDays = new Map();
    for (const e of S) {
      if (!e || typeof e !== 'object' || isAd(e)) continue;
      const q = strip(e.title, spre).trim().toLowerCase();
      if (q) {
        add(searches, q); records++;
        const t = e.time ? new Date(e.time) : null;
        if (t && !isNaN(t)) { if (!searchDays.has(q)) searchDays.set(q, new Set()); searchDays.get(q).add(localDay(t)); }
      }
    }
    let subs = 0; const subNames = new Set();
    for (const f of files) if (/^subscriptions\.csv$/i.test(f.name)) {
      try { for (const r of await readCSV(f.path)) { subs++; const n = r['channel title'] || r['title'] || Object.values(r)[2]; if (n) subNames.add(n.toLowerCase()); } } catch {}
    }
    records += subs;

    const topCh = top(ch, 5);
    if (topCh.length) {
      cards.push({ title: 'Channels you watch most', type: 'bars', anchor: 'eyes', unit: 'videos', data: topCh,
        say: `${topCh[0][0]} is your most-watched channel: ${fmt(topCh[0][1])} videos.` });
      bio.push(`YouTube: mostly ${topCh[0][0]}.`);
    }
    if (videos >= 20) {
      const pk = peakOf(hr), late = pct(hr.slice(23).concat(hr.slice(0, 4)).reduce((a, b) => a + b, 0), videos);
      cards.push({ title: 'When you watch YouTube', type: 'line', anchor: 'head', data: hr, mark: pk, markLabel: hourLabel(pk),
        say: `Your YouTube peaks at ${hourLabel(pk)}.${late >= 15 ? ` ${late}% of what you watch is after 11 PM.` : ''}` });
    }
    if (ads) {
      const ta = top(adTitles, 1)[0];
      cards.push({ title: 'Ads Google logged', type: 'fact', anchor: 'chest', big: fmt(ads),
        small: 'ads in your watch history: Google records the ones it showed you.',
        say: `Google kept a record of ${fmt(ads)} ads it showed you${ta && ta[1] > 1 ? `; "${short(ta[0])}" came up ${fmt(ta[1])} times` : ''}.` });
    }
    const topQ = top(searches, 5);
    if (topQ.length >= 3) {
      cards.push({ title: 'What you ask YouTube', type: 'list', anchor: 'head', data: topQ.map(([q, n]) => n > 1 ? `${q} (${n})` : q),
        say: `You've searched YouTube ${fmt([...searches.values()].reduce((a, b) => a + b, 0))} times. Top search: "${topQ[0][0]}".` });
    }
    if (ch.size >= 20) {
      const once = [...ch.values()].filter(n => n === 1).length;
      cards.push({ title: 'One-off channels', type: 'fact', anchor: 'handR', big: `${pct(once, ch.size)}%`,
        small: `of the ${fmt(ch.size)} channels you've watched, you only ever saw once.`,
        say: `You've watched ${fmt(ch.size)} different channels, and ${fmt(once)} of them just once: mostly where the algorithm sent you.` });
    }
    const big = top(day, 1)[0];
    if (big && big[1] >= 15) {
      cards.push({ title: 'Deepest rabbit hole', type: 'fact', anchor: 'legs', big: fmt(big[1]),
        small: `videos in one day (${new Date(big[0] + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}).`,
        say: `Your biggest YouTube day: ${fmt(big[1])} videos on ${new Date(big[0] + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.` });
      if (big[1] >= 40) bio.push('Falls down rabbit holes.');
    }
    // the same question, on many different days
    const asked = [...searchDays].map(([q, d]) => [q, d.size]).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]);
    if (asked.length) {
      cards.push({ title: 'Questions you keep asking', type: 'list', anchor: 'head', data: asked.slice(0, 4).map(([q, n]) => `${q} (${n} days)`),
        say: `You've searched "${asked[0][0]}" on ${fmt(asked[0][1])} different days.` });
    }
    if (subs && ch.size) {
      const lower = new Map([...ch].map(([k, v]) => [k.toLowerCase(), v]));
      const never = [...subNames].filter(n => !lower.has(n)).length;
      const binged = topCh.filter(([n]) => !subNames.has(n.toLowerCase()));
      cards.push({ title: 'Subscriptions', type: 'fact', anchor: 'handL', big: fmt(subs), small: never ? `channels you subscribe to. ${fmt(never)} you never watched.` : 'channels you subscribe to.',
        say: `You subscribe to ${fmt(subs)} channels${never ? ` and never watched ${fmt(never)} of them` : ''}, yet watched ${fmt(ch.size)} different ones.` });
      if (binged.length) cards.push({ title: 'Binge, never subscribe', type: 'list', anchor: 'eyes', data: binged.slice(0, 4).map(([n, v]) => `${n} (${fmt(v)})`),
        say: `You've watched ${fmt(binged[0][1])} videos from ${binged[0][0]} without subscribing.` });
    }
    // shared with the cross-app step in links.mjs (never sent to the page)
    const extra = { events: { YouTube: times }, decided: [], adTitles: [...adTitles.keys()],
      attention: { videos, chosen: ch.size >= 20 ? pct([...ch.values()].filter(n => n === 1).length, ch.size) : null, chosenWhat: 'channels you only ever saw once',
                   ads, adBase: videos, adBaseWhat: 'videos' } };
    return { records, cards, bio, extra };
  },
};

const safe = f => safeJSON(f.path);
const arrayOf = j => Array.isArray(j) ? j : [];
const isAd = e => Array.isArray(e.details) && e.details.some(d => /ads/i.test(d?.name || ''));
function prefix(list) {
  const w = tally(); let n = 0;
  for (const e of list.slice(0, 500)) { const m = typeof e?.title === 'string' && e.title.match(/^(\S+(?: for)?)\s/); if (m) { add(w, m[1]); n++; } }
  const t = top(w, 1)[0]; return t && t[1] > n * 0.6 ? t[0] : '';
}
const strip = (s, p) => typeof s !== 'string' ? '' : p && s.startsWith(p + ' ') ? s.slice(p.length + 1) : s;
const short = s => s.length > 40 ? s.slice(0, 39) + '…' : s;
const localDay = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
