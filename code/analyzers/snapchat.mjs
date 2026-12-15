// Snapchat analyzer: reads the "My Data" export (json/ folder).
//   user_profile.json      interest categories, age group, how you split your time, engagement counts
//   location_history.json  location points and areas visited
//   account.json           login countries (for trips)
//   snap_history.json      only the time of each snap; never who or what
// Chat history and memories are never read.
import { safeJSON, tally, add, top, hours, hourLabel, peakOf, fmt, pct, when, afterMidnightShare } from './common.mjs';

export default {
  id: 'snapchat',
  name: 'Snapchat',
  color: '#f5e663',
  how: 'Snapchat: Settings > My Data (accounts.snapchat.com). Tick "Export your JSON files", submit, and download the zip when it arrives.',
  accepts: f => /^(user_profile|location_history|account|snap_history)\.json$/i.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;
    const get = async n => { const f = files.find(f => f.name.toLowerCase() === n); return f ? safeJSON(f.path) : null; };

    const prof = await get('user_profile.json') || {};
    const interests = [].concat(prof['Interest Categories'] || []).filter(x => typeof x === 'string');
    const content = [].concat(prof['Content Categories'] || []).filter(x => typeof x === 'string');
    const demo = prof.Demographics || {};
    records += interests.length + content.length;
    if (interests.length) {
      cards.push({ title: 'Snapchat files you under', type: 'list', anchor: 'head', data: interests.slice(0, 4),
        say: `Snapchat puts you in ${fmt(interests.length)} interest groups for advertisers${demo['Cohort Age'] ? `, aged ${demo['Cohort Age']}` : ''}${interests.find(i => /night/i.test(i)) ? `, including "${interests.find(i => /night/i.test(i))}"` : ''}.` });
    }
    const split = [].concat(prof['Breakdown of Time Spent on App'] || []).map(s => String(s).match(/^(.+?):\s*([\d.]+)%/)).filter(Boolean).map(m => [m[1], +m[2]]);
    if (split.length >= 2) {
      split.sort((a, b) => b[1] - a[1]);
      cards.push({ title: 'Where your Snapchat time goes', type: 'bars', anchor: 'eyes', unit: '%', data: split.slice(0, 5),
        say: `Snapchat measures how you split your time: ${split[0][1]}% on ${split[0][0]}, ${split[1][1]}% on ${split[1][0]}.` });
    }
    const eng = [].concat(prof.Engagement || []).filter(e => e && e.Event).map(e => [e.Event, +e.Occurrences || 0]);
    const opens = eng.find(([k]) => /application opens|app opens/i.test(k));
    if (opens) cards.push({ title: 'Times you opened it', type: 'fact', anchor: 'handR', big: fmt(opens[1]),
      small: 'app opens Snapchat counted.',
      say: `Snapchat counted ${fmt(opens[1])} app opens${eng.length > 1 ? ` and ${eng.filter(e => e !== opens).length} other things it tracks, like ${eng.filter(e => e !== opens)[0][0].toLowerCase()}` : ''}.` });

    // ---- location
    const loc = await get('location_history.json') || {};
    const pts = [].concat(loc['Location History'] || []), areas = [].concat(loc['Areas you may have visited in the last two years'] || []);
    const hw = loc['Home & Work'] && typeof loc['Home & Work'] === 'object' ? Object.keys(loc['Home & Work']).filter(k => loc['Home & Work'][k]) : [];
    records += pts.length + areas.length;
    if (pts.length || areas.length) {
      cards.push({ title: 'Snap Map remembers', type: 'fact', anchor: 'feet', big: fmt(pts.length),
        small: `location points stored${hw.length ? `; ${hw.map(s => s.toLowerCase()).join(' and ')} marked` : ''}.`,
        say: `Snapchat kept ${fmt(pts.length)} points of where you were${hw.length ? ` and has worked out your ${hw.map(s => s.toLowerCase()).join(' and ')}` : ''}${areas.length ? `, plus ${areas.length} areas you visited` : ''}.` });
    }
    if (areas.length) {
      const named = areas.map(a => [when(a.Time), [a.City, a.Region].filter(Boolean).join(', ')]).filter(([t, n]) => n).sort((a, b) => (b[0] || 0) - (a[0] || 0));
      if (named.length) cards.push({ title: 'Areas it saw you in', type: 'list', anchor: 'legs', data: named.slice(0, 4).map(([t, n]) => t ? `${t.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}: ${n}` : n),
        say: `Snapchat lists ${named.length} areas you may have visited, most recently ${named[0][1]}.` });
    }

    // ---- snaps: only when
    const sh = await get('snap_history.json') || {}, hr = hours(), times = [];
    for (const k of Object.keys(sh)) for (const s of [].concat(sh[k] || [])) { const t = when(s?.Created); if (t) { hr[t.getHours()]++; times.push(+t); records++; } }
    if (times.length >= 30) {
      const pk = peakOf(hr), late = afterMidnightShare(hr);
      cards.push({ title: 'When you snap', type: 'line', anchor: 'handL', data: hr, mark: pk, markLabel: hourLabel(pk),
        say: `${fmt(times.length)} snaps sent and received, peaking around ${hourLabel(pk)}.${late >= 10 ? ` ${late}% after midnight.` : ''}` });
      if (late >= 15) bio.push('Snaps after midnight.');
    }

    // ---- login countries, for trips
    const acc = await get('account.json') || {}, places = [];
    for (const l of [].concat(acc['Login History'] || [])) { const t = when(l?.Created), cc = String(l?.Country || '').toUpperCase(); if (t && /^[A-Z]{2}$/.test(cc)) places.push([+t, cc]); }

    const extra = { events: { Snapchat: times }, decided: [...interests, ...content], advertisers: [], places, attention: {} };
    return { records, cards, bio, extra };
  },
};
