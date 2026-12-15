// Facebook analyzer: reads the "Download your information" export in JSON format.
//   activity off Meta     other apps and websites reporting what you did there
//   ads interests, other categories, advertisers using your information
//   reactions, searches, friends (counted), login locations (country only)
// Messages, comments and post text are never read. Both the older layout ({"..._v2": [...]})
// and the newer one (entries with "label_values") are understood.
import { safeJSON, fixText, tally, add, top, hours, hourLabel, peakOf, fmt, pct, when, firstArray, afterMidnightShare } from './common.mjs';

const N = {
  off: /^(your_activity_off_meta_technologies|your_off-facebook_activity|apps_and_websites_off_of_meta)\.json$/i,
  interests: /^ads_interests\.json$/i,
  cats: /^other_categories_used_to_reach_you\.json$/i,
  advertisers: /^advertisers_using_your_activity_or_information\.json$/i,
  clicked: /^advertisers_you'?ve_interacted_with\.json$/i,
  reactions: /^likes_and_reactions(_\d+)?\.json$/i,
  searches: /^your_search_history\.json$/i,
  friends: /^your_friends\.json$/i,
  removed: /^removed_friends\.json$/i,
  logins: /^(account_activity|logins_and_logouts)\.json$/i,
};
const FOOD = /deliveroo|uber ?eats|just ?eat|domino|mcdonald|kfc|pizza|grubhub|doordash/i;

export default {
  id: 'facebook',
  name: 'Facebook',
  color: '#6f9cf5',
  how: 'Facebook: Settings > Accounts Centre > Your information and permissions > Download your information. Pick JSON format and "All time". Drop the zip here.',
  accepts: f => Object.values(N).some(re => re.test(f.name)) && !/messages|inbox/i.test(f.rel),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;
    const get = async re => { const out = []; for (const f of files.filter(f => re.test(f.name))) { const j = await safeJSON(f.path); if (j) out.push(j); } return out; };
    const list = async re => (await get(re)).flatMap(firstArray);

    // ---- apps and sites that report back to Meta
    const off = await list(N.off), byApp = [], foodLate = [], kinds = tally();
    for (const o of off) {
      const name = fixText(o?.name || lv(o, /name|app|website/)); if (!name) continue;
      const ev = Array.isArray(o.events) ? o.events : [];
      byApp.push([name, ev.length || 1]); records += ev.length;
      const purch = ev.filter(e => /purchase/i.test(e.type || ''));
      if (purch.length) add(kinds, `${name}: ${fmt(purch.length)} purchase${purch.length > 1 ? 's' : ''}`, purch.length);
      if (FOOD.test(name)) for (const e of purch) { const t = when(e.timestamp); if (t && (t.getHours() < 4)) foodLate.push(+t); }
    }
    byApp.sort((a, b) => b[1] - a[1]);
    if (byApp.length) {
      const total = byApp.reduce((s, x) => s + x[1], 0);
      cards.push({ title: 'Apps that report to Meta', type: 'bars', anchor: 'earR', unit: 'events', data: byApp.slice(0, 5),
        say: `${fmt(byApp.length)} apps and websites told Meta what you did on them: ${fmt(total)} times in all. ${byApp[0][0]} reported you most (${fmt(byApp[0][1])}).` });
    }
    if (kinds.size) {
      cards.push({ title: 'Purchases Meta heard about', type: 'list', anchor: 'handR', data: top(kinds, 4).map(([k]) => k),
        say: `Meta was told about ${fmt([...kinds.values()].reduce((a, b) => a + b, 0))} things you bought outside Facebook, from ${kinds.size} different businesses.` });
    }
    if (foodLate.length >= 5) {
      cards.push({ title: 'Late-night orders, reported', type: 'fact', anchor: 'chest', big: fmt(foodLate.length),
        small: 'food orders after midnight that delivery apps passed to Meta.',
        say: `Food delivery apps told Meta about ${fmt(foodLate.length)} orders you placed between midnight and 4 AM.` });
      bio.push('Orders food after midnight.');
    }

    // ---- what Meta decided
    const topics = (await list(N.interests)).map(x => fixText(typeof x === 'string' ? x : x?.name || lv(x, /name|interest|topic/))).filter(Boolean);
    const cats = (await list(N.cats)).map(x => fixText(typeof x === 'string' ? x : x?.name || lv(x, /name|categor/))).filter(Boolean);
    records += topics.length + cats.length;
    if (topics.length >= 3) cards.push({ title: 'Facebook thinks you like', type: 'list', anchor: 'earL', data: topics.slice(0, 4),
      say: `Facebook's ad system lists ${fmt(topics.length)} interests for you, starting with ${topics.slice(0, 2).join(' and ')}.` });
    if (cats.length) cards.push({ title: 'Categories you\'re sold as', type: 'list', anchor: 'head', data: cats.slice(0, 4),
      say: `Meta also files you under ${fmt(cats.length)} life categories advertisers can pick, like "${cats[0]}".` });

    const adv = await list(N.advertisers), advNames = [];
    let uploaded = 0;
    for (const a of adv) { const n = fixText(a?.advertiser_name || a?.name || lv(a, /advertiser|name/)); if (!n) continue; advNames.push(n); if (a.has_data_file_custom_audience || /data file|uploaded|list/i.test(JSON.stringify(a.label_values || ''))) uploaded++; }
    records += advNames.length;
    if (advNames.length) cards.push({ title: 'Advertisers with your data', type: 'fact', anchor: 'handL', big: fmt(advNames.length),
      small: uploaded ? `businesses; ${fmt(uploaded)} uploaded a list with you on it.` : 'businesses used your information.',
      say: `${fmt(advNames.length)} advertisers have used your information on Facebook${uploaded ? `, and ${fmt(uploaded)} of them uploaded a customer list that had you on it` : ''}.` });

    // ---- your own activity: only when
    const hr = hours(), times = [];
    for (const r of await list(N.reactions)) { const t = when(r?.timestamp); if (t) { hr[t.getHours()]++; times.push(+t); records++; } }
    const searches = tally();
    for (const s of await list(N.searches)) {
      const t = when(s?.timestamp); if (t) times.push(+t);
      const q = fixText(s?.data?.[0]?.text || s?.attachments?.[0]?.data?.[0]?.text || lv(s, /search|query|text/));
      if (q) { add(searches, q.toLowerCase()); records++; }
    }
    if (times.length >= 30) {
      const pk = peakOf(hr), late = afterMidnightShare(hr);
      cards.push({ title: 'When you react', type: 'line', anchor: 'eyes', data: hr, mark: pk, markLabel: hourLabel(pk),
        say: `Most of your likes and reactions happen around ${hourLabel(pk)}.${late >= 10 ? ` ${late}% after midnight.` : ''}` });
    }
    const fr = (await list(N.friends)).length, rem = (await list(N.removed)).length;
    if (fr) { records += fr + rem;
      cards.push({ title: 'Friends, kept and cut', type: 'bars', anchor: 'feet', unit: 'people', data: [['Friends', fr], ['Removed', rem]],
        say: `You have ${fmt(fr)} Facebook friends${rem ? ` and Facebook remembers the ${fmt(rem)} you removed` : ''}.` }); }

    // ---- where you logged in from (country only), for trips
    const places = [], abroad = tally();
    for (const l of await list(N.logins)) {
      const t = when(l?.timestamp), cc = (l?.country || lv(l, /country/) || '').toUpperCase();
      if (t && /^[A-Z]{2}$/.test(cc)) { places.push([+t, cc]); add(abroad, cc); }
    }

    const extra = { events: { Facebook: times }, decided: [...topics, ...cats], advertisers: advNames, places, attention: {} };
    return { records, cards, bio, extra };
  },
};

// newer exports: {"label_values":[{"label":"Name","value":"ASOS"}, ...]}
function lv(o, re) {
  const L = o && Array.isArray(o.label_values) ? o.label_values : null; if (!L) return '';
  const hit = L.find(x => re.test(String(x.label || '')) && typeof x.value === 'string') || L.find(x => typeof x.value === 'string');
  return hit ? hit.value : '';
}
