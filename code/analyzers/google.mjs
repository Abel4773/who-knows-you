// Google analyzer: Takeout (Search activity, Chrome history) plus the Maps Timeline exported from your phone.
//   My Activity/Search/MyActivity.json   "Searched for ..." entries with times
//   Chrome/History.json                  sites visited (only the website name is used)
//   Timeline.json / location-history.json  places and trips (Maps app > Settings > Location & privacy > Export Timeline data)
// YouTube from Takeout is read by the YouTube source instead.
import { safeJSON, tally, add, top, hours, hourLabel, peakOf, fmt, pct, when, afterMidnightShare } from './common.mjs';

const SEARCH = /my activity\/(search|google search)\/myactivity\.json$/i;
const CHROME = /chrome\/(browser)?history\.json$/i;
const TIMELINE = /^(timeline|location-history)\.json$/i;
const R = 6371;
const km = (a, b) => { const r = x => x * Math.PI / 180, dLa = r(b[0] - a[0]), dLo = r(b[1] - a[1]);
  return 2 * R * Math.asin(Math.sqrt(Math.sin(dLa / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLo / 2) ** 2)); };
const ll = s => { const m = String(s || '').match(/(-?\d+(?:\.\d+)?)°?,\s*(-?\d+(?:\.\d+)?)/); return m ? [+m[1], +m[2]] : null; };

export default {
  id: 'google',
  name: 'Google',
  color: '#5fd38d',
  how: 'Google: takeout.google.com, pick "My Activity" (JSON) and "Chrome", then drop the zip here. For places, export Timeline from the Google Maps app (Settings > Location & privacy) and drop Timeline.json here too.',
  accepts: f => SEARCH.test(f.rel) || CHROME.test(f.rel) || TIMELINE.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;
    const load = f => safeJSON(f.path);

    // ---- searches
    const q = tally(), night = tally(), hr = hours(), times = [];
    for (const f of files.filter(f => SEARCH.test(f.rel))) for (const e of [].concat(await load(f) || [])) {
      const m = String(e?.title || '').match(/^Searched for (.+)$/); if (!m) continue;
      const t = when(e.time), s = m[1].trim().toLowerCase(); add(q, s); records++;
      if (t) { hr[t.getHours()]++; times.push(+t); if (t.getHours() < 4) add(night, s); }
    }
    if (q.size >= 5) cards.push({ title: 'What you ask Google', type: 'list', anchor: 'eyes', data: top(q, 4).map(([k, n]) => `${k} (${fmt(n)})`),
      say: `You've searched Google ${fmt(times.length)} times. Most-asked: "${top(q, 1)[0][0]}".` });
    if (night.size >= 3) {
      const nTot = [...night.values()].reduce((a, b) => a + b, 0);
      cards.push({ title: 'What you ask after midnight', type: 'list', anchor: 'head', data: top(night, 4).map(([k, n]) => `${k} (${fmt(n)})`),
        say: `Between midnight and 4 AM you've searched ${fmt(nTot)} times, most often "${top(night, 1)[0][0]}".` });
      if (/sleep|insomnia|awake|melatonin/.test([...night.keys()].join(' '))) bio.push('Googles how to sleep, at night.');
    }
    if (times.length >= 50) {
      const pk = peakOf(hr), late = afterMidnightShare(hr);
      cards.push({ title: 'When you search', type: 'line', anchor: 'earR', data: hr, mark: pk, markLabel: hourLabel(pk),
        say: `Your Google searches peak around ${hourLabel(pk)}.${late >= 10 ? ` ${late}% happen after midnight.` : ''}` });
    }

    // ---- Chrome: sites, by name only
    const sites = tally(), chromeT = [];
    for (const f of files.filter(f => CHROME.test(f.rel))) {
      const j = await load(f), list = j?.['Browser History'] || (Array.isArray(j) ? j : []);
      for (const v of list) { let host = ''; try { host = new URL(v.url).hostname.replace(/^www\./, ''); } catch {} if (host) add(sites, host); if (v.time_usec) chromeT.push(Math.floor(v.time_usec / 1000)); records++; }
    }
    if (sites.size >= 3) cards.push({ title: 'Sites you live on', type: 'bars', anchor: 'handL', unit: 'visits', data: top(sites, 5),
      say: `Chrome logged ${fmt(chromeT.length)} page visits. ${top(sites, 1)[0][0]} is your most visited site.` });

    // ---- Timeline: home time and trips
    const visits = [];       // [start, end, [lat,lng], type]
    let home = null;
    for (const f of files.filter(f => TIMELINE.test(f.name))) {
      const j = await load(f); if (!j) continue;
      const segs = Array.isArray(j) ? j : j.semanticSegments || [];
      for (const fp of j.userLocationProfile?.frequentPlaces || []) if (/home/i.test(fp.label)) home = ll(fp.placeLocation);
      for (const s of segs) {
        const v = s.visit; if (!v) continue;
        const p = ll(v.topCandidate?.placeLocation?.latLng || v.topCandidate?.placeLocation), a = when(s.startTime), b = when(s.endTime);
        if (p && a && b) { visits.push([+a, +b, p, String(v.topCandidate?.semanticType || '').toUpperCase()]); records++; }
      }
    }
    if (visits.length >= 20) {
      if (!home) { const h = visits.find(v => v[3] === 'HOME'); home = h ? h[2] : visits[0][2]; }
      const dur = v => Math.max(0, v[1] - v[0]), tot = visits.reduce((s, v) => s + dur(v), 0);
      const atHome = visits.filter(v => v[3] === 'HOME' || km(v[2], home) < 0.3).reduce((s, v) => s + dur(v), 0);
      // trips: days with a stop more than 150 km from home, joined when no more than a day apart
      const away = new Map();
      for (const v of visits) { const d = km(v[2], home); if (d > 150) { const k = new Date(v[0]).toDateString(); away.set(k, Math.max(away.get(k) || 0, d)); } }
      const dayList = [...away].map(([k, d]) => [new Date(k).getTime(), d]).sort((a, b) => a[0] - b[0]), trips = [];
      for (const [t, d] of dayList) { const last = trips.at(-1); if (last && t - last.to <= 2 * 864e5) { last.to = t; last.km = Math.max(last.km, d); } else trips.push({ from: t, to: t, km: d }); }
      cards.push({ title: 'Google knows where you sleep', type: 'fact', anchor: 'feet', big: `${pct(atHome, tot)}%`,
        small: `of the time Google logged, you were home. ${fmt(visits.length)} stops recorded.`,
        say: `Google Maps recorded ${fmt(visits.length)} places you stopped, worked out which one is home, and logged ${pct(atHome, tot)}% of your time there.` });
      if (trips.length) cards.push({ title: 'Trips Google tracked', type: 'list', anchor: 'legs',
        data: trips.slice(-4).reverse().map(x => `${new Date(x.from).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}: ${Math.round((x.to - x.from) / 864e5) + 1} days, ${fmt(x.km)} km away`),
        say: `Google followed you on ${trips.length} trip${trips.length > 1 ? 's' : ''} more than 150 km from home; the furthest was ${fmt(Math.max(...trips.map(x => x.km)))} km.` });
    }

    const extra = { events: { Google: times }, decided: [], advertisers: [], attention: {} };
    return { records, cards, bio, extra };
  },
};
