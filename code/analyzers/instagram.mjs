// Instagram analyzer: reads a "Download your information" export in JSON format.
// Meta reshuffles the folder layout often, so files are matched by name anywhere in the export
// and their contents are read generically. Two layouts are understood:
//   older: string_map_data / string_list_data / title / timestamp
//   newer (2024+): label_values: [{label,value}, {label,vec:[{value}]}, {title:'Owner', dict:[{dict:[{label,value}]}]}]
// Private messages are never opened.
import { safeJSON, fixText, tally, add, top, hours, hourLabel, peakOf, fmt, pct } from './common.mjs';

export default {
  id: 'instagram',
  name: 'Instagram',
  color: '#f0508a',
  how: 'Instagram > Settings > Accounts Centre > Your information and permissions > Download your information. Choose format JSON (not HTML). It arrives as a zip.',
  accepts: f => /\.json$/i.test(f.name) && !/(^|\/)messages\//i.test(f.rel),

  async analyze(files) {
    const find = re => files.filter(f => re.test(f.name));
    const interests = new Set(), advertisers = new Set(), adAuthors = tally(), liked = tally(), hr = hours();
    const followers = new Set(), following = new Set();
    let records = 0, actions = 0, adsSeen = 0, viewedN = 0;
    const times = [], viewed = tally();

    // what Instagram thinks you're into (ad interests / "your topics")
    for (const f of find(/^(ads_interests|your_topics|recommended_topics|topics)\.json$/i)) {
      for (const o of objects(await safe(f))) {
        for (const [k, v] of Object.entries(o.string_map_data || {}))
          if (/name|interest|topic/i.test(k) && v?.value) { interests.add(fixText(v.value)); records++; }
        for (const [k, v] of Object.entries(labels(o)))
          for (const x of [].concat(v)) if (/name|interest|topic/i.test(k) && typeof x === 'string' && x) { interests.add(fixText(x)); records++; }
      }
    }
    for (const f of find(/^other_categories_used_to_reach_you\.json$/i)) {
      for (const v of Object.values(labels(await safe(f)))) for (const x of [].concat(v)) if (typeof x === 'string' && x) { interests.add(fixText(x)); records++; }
    }
    // advertisers who uploaded a list with you on it / used your activity
    for (const f of find(/^advertisers_using_your_activity_or_information\.json$/i)) {
      const j = await safe(f);
      walkJSON(j, (k, v) => { if (k === 'advertiser_name' && typeof v === 'string') { advertisers.add(fixText(v)); records++; } });
      // newer layout: lists named 'Advertisers using your activity or information', 'Marketers who have your information'
      for (const [k, v] of Object.entries(labels(j))) if (/using your activity|have your information|uploaded/i.test(k))
        for (const x of [].concat(v)) if (typeof x === 'string' && x) { advertisers.add(fixText(x)); records++; }
    }
    // ads you've seen
    for (const f of find(/^ads_viewed\.json$/i)) {
      for (const o of objects(await safe(f))) { const a = o.string_map_data?.Author?.value || owner(o); if (a) { add(adAuthors, fixText(a)); adsSeen++; records++; } }
    }
    // likes: who you like most, and when you're active
    for (const f of find(/^(liked_posts|liked_comments|story_likes)\.json$/i)) {
      for (const o of objects(await safe(f))) {
        const who = o.title || owner(o) || o.string_list_data?.[0]?.value?.match?.(/^[\w.]+$/)?.[0];
        if (who && /^liked_posts/i.test(f.name)) add(liked, fixText(who));
        stamps(o, t => { hr[new Date(t * 1000).getHours()]++; actions++; times.push(t * 1000); });
        records++;
      }
    }
    // your own posts, comments and stories: activity times only
    for (const f of find(/^(post_comments.*|reels_comments|posts_\d+|stories|reels)\.json$/i)) {
      for (const o of objects(await safe(f))) { stamps(o, t => { hr[new Date(t * 1000).getHours()]++; actions++; times.push(t * 1000); }); records++; }
    }
    // posts and videos Instagram put in front of you (newer exports): whose, and when
    for (const f of find(/^(posts_viewed|videos_watched)\.json$/i)) {
      for (const o of objects(await safe(f))) { const w = owner(o); if (w) { add(viewed, fixText(w).toLowerCase()); viewedN++; records++; } stamps(o, t => times.push(t * 1000)); }
    }
    // followers / following
    for (const f of find(/^followers(_\d+)?\.json$/i)) for (const o of objects(await safe(f))) { const u = handle(o); if (u) { followers.add(u); records++; } }
    for (const f of find(/^following\.json$/i)) for (const o of objects(await safe(f))) { const u = handle(o); if (u) { following.add(u); records++; } }

    const cards = [], bio = [];
    if (interests.size) {
      const list = [...interests];
      cards.push({ title: 'Instagram thinks you like', type: 'list', anchor: 'eyes', data: list.slice(0, 5),
        say: `Instagram's ad profile lists ${fmt(list.length)} interests for you, starting with ${list.slice(0, 2).join(' and ')}.` });
    }
    if (advertisers.size) {
      cards.push({ title: 'Advertisers with your data', type: 'fact', anchor: 'chest', big: fmt(advertisers.size),
        small: 'companies uploaded a list with you on it, or used your activity.',
        say: `${fmt(advertisers.size)} advertisers have your info, including ${[...advertisers].slice(0, 2).join(' and ')}.` });
    }
    const fav = top(liked, 5);
    if (fav.length) {
      cards.push({ title: 'Accounts you like most', type: 'bars', anchor: 'handR', unit: 'likes', data: fav,
        say: `You've liked ${fmt(fav[0][1])} posts from ${fav[0][0]}. More than anyone else.` });
    }
    if (actions >= 20) {
      const pk = peakOf(hr), late = pct(hr.slice(23).concat(hr.slice(0, 4)).reduce((a, b) => a + b, 0), actions);
      cards.push({ title: 'When you scroll', type: 'line', anchor: 'handL', data: hr, mark: pk, markLabel: hourLabel(pk),
        say: `You're most active on Instagram around ${hourLabel(pk)}.${late >= 15 ? ` ${late}% of your likes and comments happen after 11 PM.` : ''}` });
      if (pk >= 22 || pk < 4) bio.push('Scrolls late.');
    }
    if (following.size && followers.size) {
      const noBack = [...following].filter(u => !followers.has(u)).length;
      cards.push({ title: "Don't follow back", type: 'fact', anchor: 'handL', big: fmt(noBack),
        small: `of the ${fmt(following.size)} accounts you follow don't follow you back.`,
        say: `You follow ${fmt(following.size)} accounts and ${fmt(noBack)} of them don't follow you back (${pct(noBack, following.size)}%).` });
    }
    const ads = top(adAuthors, 5);
    if (ads.length) {
      cards.push({ title: 'Ads shown to you most', type: 'bars', anchor: 'eyes', unit: 'ads', data: ads,
        say: `Of ${fmt(adsSeen)} ads in your history, ${ads[0][0]} showed up most: ${fmt(ads[0][1])} times.` });
    }
    // accounts you like constantly but don't follow
    if (following.size && fav.length) {
      const nf = top(liked, 50).filter(([u]) => !following.has(u.toLowerCase())).slice(0, 4);
      if (nf.length >= 2) cards.push({ title: "Like, but don't follow", type: 'list', anchor: 'handR', data: nf.map(([u, n]) => `${u} (${fmt(n)} likes)`),
        say: `You've liked ${nf[0][0]}'s posts ${fmt(nf[0][1])} times without ever following them.` });
    }
    // accounts Instagram keeps showing you vs how often you actually like them
    if (viewedN >= 50) {
      const lk = new Map([...liked].map(([u, n]) => [u.toLowerCase(), n]));
      const watched = top(viewed, 40).filter(([u, n]) => n >= 20).map(([u, n]) => [u, n, lk.get(u) || 0]).filter(([, n, l]) => l <= n * 0.25).sort((a, b) => a[2] / a[1] - b[2] / b[1]);
      if (watched.length) {
        const [u, n, l] = watched[0];
        cards.push({ title: 'Watch, never like', type: 'fact', anchor: 'eyes', big: fmt(n),
          small: `times you looked at ${u}'s posts, with ${l ? `only ${fmt(l)} likes` : 'zero likes'}.`,
          say: `Instagram shows you ${u} a lot: ${fmt(n)} views, ${l ? `but only ${fmt(l)} likes` : 'and you have never liked one'}.` });
      }
    }
    if (interests.size) bio.push(`Instagram says: ${[...interests].slice(0, 2).join(', ').toLowerCase()}.`);
    // shared with the cross-app step in links.mjs (never sent to the page)
    const fromStrangers = following.size && viewedN ? [...viewed].reduce((s, [u, n]) => s + (following.has(u) ? 0 : n), 0) : null;
    const extra = { events: { Instagram: times }, decided: [...interests], advertisers: [...advertisers], adTitles: [...adAuthors.keys()],
      attention: { chosen: fromStrangers != null ? pct(fromStrangers, viewedN) : null, chosenWhat: "posts from accounts you don't follow",
                   ads: adsSeen, adBase: viewedN, adBaseWhat: 'posts viewed' } };
    return { records, cards, bio, extra };
  },
};

const safe = f => safeJSON(f.path);
// every object in the file that looks like an entry (has string_map_data / string_list_data / title+timestamp)
function objects(j) {
  // stops at the first match, so a post's own media items aren't counted as extra entries
  const out = [], isEntry = v => v.string_map_data || v.string_list_data || (Array.isArray(v.label_values) && v.timestamp) || (v.title !== undefined && (v.timestamp || v.creation_timestamp));
  const go = v => { if (Array.isArray(v)) v.forEach(go); else if (v && typeof v === 'object') { if (isEntry(v)) out.push(v); else Object.values(v).forEach(go); } };
  go(j);
  return out;
}
function walkJSON(j, fn, k = '') {
  if (Array.isArray(j)) { for (const v of j) walkJSON(v, fn, k); return; }
  if (j && typeof j === 'object') { fn(k, j); for (const [kk, v] of Object.entries(j)) { if (v && typeof v === 'object') walkJSON(v, fn, kk); else fn(kk, v); } }
}
function stamps(o, cb) {
  let seen = false;
  walkJSON(o, (k, v) => { if (!seen && (k === 'timestamp' || k === 'creation_timestamp') && typeof v === 'number' && v > 1e9) { cb(v); seen = true; } });
}
// newer layout: flatten label_values into {label: value | [values] | {nested labels}}
function labels(o) {
  const m = {};
  for (const it of (o && Array.isArray(o.label_values) ? o.label_values : [])) {
    const k = it.label || it.title; if (!k) continue;
    if ('value' in it) m[k] = it.value;
    else if (Array.isArray(it.vec)) m[k] = it.vec.map(x => x?.value).filter(Boolean);
    else if (Array.isArray(it.dict)) { const n = {}; for (const d of it.dict) for (const x of (d.dict || [d])) if (x?.label) n[x.label] ??= x.value; m[k] = n; }
  }
  return m;
}
function owner(o) { const m = labels(o), w = m.Owner || m.Author; return typeof w === 'string' ? w : (w?.Name || w?.Username || null); }
function handle(o) { const v = o.string_list_data?.[0]?.value || o.title; return typeof v === 'string' && v ? v.toLowerCase() : null; }
