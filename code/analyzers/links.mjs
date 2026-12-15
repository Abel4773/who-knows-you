// Cross-app insights: things no single company can see, because only this app holds all your exports.
// Each analyzer hands over an "extra" object (kept on the server, never sent to the page):
//   events:   { AppName: [epoch ms, ...] }     things you did, with times
//   decided:  [ 'label', ... ]                 what the company inferred about you (ad labels, interests)
//   advertisers, adTitles: [ 'name', ... ]     who targeted you
//   attention: { hours, chosen, chosenWhat, ads, adBase, adBaseWhat }
import { tally, add, top, fmt, pct } from './common.mjs';

export const LINK = { name: 'Across apps', color: '#f4ecd0' };

export function linkCards(sources) {
  const got = sources.filter(s => s.extra);
  const cards = [];
  lonelyHours(got, cards);
  whatTheyDecided(got, cards);
  seasons(got, cards);
  lifeEvents(got, cards);
  sleepCost(got, cards);
  attention(got, cards);
  return cards.map(c => ({ ...c, source: LINK.name, color: LINK.color }));
}

// a "night" runs 6 AM to 6 AM, so 1 AM belongs to the evening before
const nightKey = t => { const d = new Date(t - 6 * 36e5); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const afterMidnight = t => new Date(t).getHours() < 4;

// ---------- 1. lonely hours: late-night use of other apps vs Hinge likes ----------
function lonelyHours(S, cards) {
  const hinge = S.flatMap(s => s.extra.events?.Hinge || []);
  const apps = [];
  for (const s of S) for (const [app, ts] of Object.entries(s.extra.events || {})) if (app !== 'Hinge' && ts.length) apps.push([app, ts]);
  if (!apps.length) return;

  // which app you're on after midnight, on how many nights
  const lateBy = tally(), lateNights = new Set(), activeNights = new Set();
  for (const [app, ts] of apps) {
    const mine = new Set();
    for (const t of ts) { const k = nightKey(t); activeNights.add(k); if (afterMidnight(t)) { mine.add(k); lateNights.add(k); } }
    if (mine.size) add(lateBy, app, mine.size);
  }
  const who = top(lateBy, 5);
  if (who.length >= 2 && lateNights.size >= 10) {
    cards.push({ title: 'Who keeps you up', type: 'bars', anchor: 'head', unit: 'nights', data: who,
      say: `${who[0][0]} keeps you up most: you're on it after midnight on ${fmt(who[0][1])} nights. ${who.length} apps have you awake past 12.` });
  }
  if (hinge.length < 30) return;
  // how late each night ran: number of things you did on other apps after midnight
  let h0 = Infinity, h1 = -Infinity; for (const t of hinge) { if (t < h0) h0 = t; if (t > h1) h1 = t; }
  const likes = tally(), lateCount = tally();
  for (const t of hinge) add(likes, nightKey(t));
  for (const [, ts] of apps) for (const t of ts) if (afterMidnight(t)) add(lateCount, nightKey(t));
  const nights = [];
  for (const k of activeNights) {
    const [y, m, d] = k.split('-').map(Number), t = new Date(y, m, d, 12).getTime();
    if (t >= h0 - 864e5 && t <= h1 + 864e5) nights.push([lateCount.get(k) || 0, likes.get(k) || 0]);   // only while you were on Hinge
  }
  if (nights.length < 30) return;
  // your latest third of nights vs your earliest third
  nights.sort((x, y) => x[0] - y[0]);
  const third = Math.floor(nights.length / 3), early = nights.slice(0, third), lateN = nights.slice(-third);
  const avg = a => a.reduce((s, [, l]) => s + l, 0) / a.length;
  const a = avg(lateN), b = avg(early), r = b ? a / b : a ? 9 : 1;
  const apps2 = who.filter(([n]) => n !== 'Hinge').slice(0, 2).map(([n]) => n).join(' or ');
  const art = S.find(s => s.extra.nightArtist)?.extra.nightArtist;
  if (r >= 1.2) {
    cards.push({ title: 'Late nights & Hinge', type: 'fact', anchor: 'chest', big: `${r.toFixed(1)}×`,
      small: 'more Hinge likes on your latest nights than your earliest.',
      say: `On your latest nights (still on ${apps2} after midnight) you send ${r.toFixed(1)}× more Hinge likes than on early nights.${art ? ` Your soundtrack those nights: ${art}.` : ''}` });
  } else if (r <= 0.83) {
    cards.push({ title: 'Late nights & Hinge', type: 'fact', anchor: 'chest', big: `${(1 / r).toFixed(1)}×`,
      small: 'fewer Hinge likes on your latest nights.',
      say: `Late nights on ${apps2} don't send you to Hinge: you swipe ${(1 / r).toFixed(1)}× less on your latest nights.` });
  } else {
    cards.push({ title: 'Late nights & Hinge', type: 'fact', anchor: 'chest', big: 'Same',
      small: 'Hinge swiping on your latest nights as on early ones.',
      say: `Staying up late on ${apps2} doesn't change your Hinge habits: about ${a.toFixed(1)} likes a night either way.${art ? ` Late-night soundtrack: ${art}.` : ''}` });
  }
}

// ---------- 2. what each company decided about you, compared ----------
const THEMES = [
  ['Fashion', /fashion|apparel|clothing|\bstyle\b|vintage|thrift|asos|depop|vinted|urban outfitters|zara|\bh&m\b|shein|\bshoes?\b|sneaker|boohoo|primark/i],
  ['Music', /music|concert|\bgigs?\b|festival|\bband\b|playlist|spotify|indie|hip.?hop|vinyl|songs?/i],
  ['Food & coffee', /\bfood|coffee|caf[eé]|restaurant|uber eats|deliveroo|just eat|cook|baking|recipe|nero|starbucks|pret\b|brunch/i],
  ['Fitness', /fitness|\bgym|gymshark|\brun(s|ning|ners?)?\b|yoga|workout|climb|\btrail|\bnike\b|adidas|\bsports?\b|cycling/i],
  ['Money', /\bbank|monzo|revolut|starling|loan|mortgage|credit|insurance|financ|invest|crypto|savings|klarna|paypal/i],
  ['Travel', /travel|holiday|flight|airline|hotel|airbnb|booking\.com|\beurope|\btrip|ryanair|easyjet/i],
  ['Gaming', /\bgam(e|es|er|ers|ing)\b|playstation|xbox|nintendo|\bsteam\b/i],
  ['Student life', /student|universit|college|duolingo|\bcourse|learn|education/i],
  ['Tech', /\btech|gadget|\bapple\b|samsung|\bphones?\b|software|early (technology )?adopter/i],
  ['Home & renting', /\bhome\b|renting|\brent\b|furniture|ikea|interior|property|\bflat\b/i],
  ['Dating', /dating|hinge|tinder|bumble|singles?\b|relationship/i],
  ['Night owl', /night owl|late.?night|midnight/i],
  ['Skating & outdoors', /skate|bike|outdoor|hiking|camping/i],
  ['Photography', /photograph|camera|\bfilm photo/i],
  ['Pets', /\bcats?\b|\bdogs?\b|\bpets?\b/i],
  ['Beauty', /beauty|skincare|skin care|make.?up|cosmetic|fragrance/i],
  ['Work & careers', /job seeker|\bjobs?\b|career|recruit|seniorit|graduate|entry level|open to work|internship/i],
  ['Film & TV', /\bfilm\b|movie|cinema|netflix|\btv\b|series|letterboxd/i],
];
function whatTheyDecided(S, cards) {
  const by = new Map();                                        // theme -> Map(company -> example)
  for (const s of S) {
    const items = [...(s.extra.decided || []), ...(s.extra.advertisers || []), ...(s.extra.adTitles || [])];
    for (const it of items) for (const [theme, re] of THEMES) if (typeof it === 'string' && re.test(it)) {
      if (!by.has(theme)) by.set(theme, new Map());
      if (!by.get(theme).has(s.name)) by.get(theme).set(s.name, it);
    }
  }
  if (!by.size) return;
  const ranked = [...by].sort((a, b) => b[1].size - a[1].size);
  const agree = ranked.filter(([, m]) => m.size >= 2);
  if (agree.length) {
    const [t, m] = agree[0];
    cards.push({ title: 'They all agree you like', type: 'list', anchor: 'eyes', data: agree.slice(0, 4).map(([t, m]) => m.size <= 2 ? `${t}: ${[...m.keys()].join(' + ')}` : `${t}: ${m.size} companies`),
      say: `${m.size} companies separately decided you're into ${t.toLowerCase()} (e.g. ${[...m].slice(0, 2).map(([c, ex]) => `${c}: "${short(ex)}"`).join(', ')}).` });
  }
  const solo = ranked.filter(([, m]) => m.size === 1);
  if (solo.length >= 2) {
    cards.push({ title: 'Only one of them thinks', type: 'list', anchor: 'head', data: solo.slice(0, 4).map(([t, m]) => `${t} (${[...m.keys()][0]} only)`),
      say: `Some guesses only one company made: ${[...solo[0][1].keys()][0]} alone thinks you're into ${solo[0][0].toLowerCase()} ("${short([...solo[0][1].values()][0])}").` });
  }
  const per = S.map(s => [s.name, [...new Set([...(s.extra.decided || []), ...(s.extra.advertisers || [])])].length]).filter(([, n]) => n > 0);
  if (per.length >= 2) {
    per.sort((a, b) => b[1] - a[1]);
    cards.push({ title: 'Profile entries on you', type: 'bars', anchor: 'chest', unit: 'labels', data: per.slice(0, 5),
      say: `${per[0][0]} holds the biggest file: ${fmt(per[0][1])} labels and advertiser lists with you on them.` });
  }
}
const short = s => s.length > 28 ? s.slice(0, 27) + '…' : s;

// ---------- 4. seasons: how late you stay up, month by month ----------
function seasons(S, cards) {
  const tot = new Array(12).fill(0), late = new Array(12).fill(0);
  for (const s of S) for (const ts of Object.values(s.extra.events || {})) for (const t of ts) { const m = new Date(t).getMonth(); tot[m]++; if (afterMidnight(t)) late[m]++; }
  if (tot.filter(n => n >= 50).length < 9) return;
  const share = tot.map((n, i) => n ? Math.round(100 * late[i] / n) : 0);
  const hi = share.indexOf(Math.max(...share)), lo = share.indexOf(Math.min(...share.map((v, i) => tot[i] >= 50 ? v : 999)));
  const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  cards.push({ title: 'Your late-night seasons', type: 'line', anchor: 'head', data: share, mark: hi, markLabel: `${M[hi].slice(0, 3)} ${share[hi]}%`, xl: ['Jan', 'Apr', 'Jul', 'Oct'],
    say: `You stay up latest in ${M[hi]}: ${share[hi]}% of everything you do on your apps is after midnight, vs ${share[lo]}% in ${M[lo]}.` });
}

// ---------- 4b. life events: moments your data changed shape ----------
// Trips (the country your apps connected from), breaks from Hinge, nights getting later or earlier,
// and big jumps or drops in how much you use your apps. Phrased as what the data shows, not why.
const MONTH = d => new Date(d).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
const DAY = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const COUNTRY = { GB: 'the UK', US: 'the US', ES: 'Spain', FR: 'France', NL: 'the Netherlands', DE: 'Germany', IT: 'Italy', PT: 'Portugal', IE: 'Ireland',
  BE: 'Belgium', GR: 'Greece', TR: 'Turkey', JP: 'Japan', AU: 'Australia', CA: 'Canada', MX: 'Mexico', TH: 'Thailand', AE: 'the UAE', PL: 'Poland',
  CH: 'Switzerland', AT: 'Austria', DK: 'Denmark', SE: 'Sweden', NO: 'Norway', CZ: 'Czechia', HR: 'Croatia', MA: 'Morocco', IN: 'India', BR: 'Brazil' };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const WEEK = 7 * 864e5;

function lifeEvents(S, cards) {
  const ev = [];                                                    // {t, text, weight}
  // trips: days where most of your plays/streams came from another country
  const places = S.flatMap(s => s.extra.places || []);
  if (places.length >= 200) {
    const all = tally(); for (const [, c] of places) add(all, c);
    const home = top(all, 1)[0][0], byDay = new Map();
    for (const [t, c] of places) { const k = dayKey(t); if (!byDay.has(k)) byDay.set(k, tally()); add(byDay.get(k), c); }
    const away = [...byDay].map(([k, m]) => { const [c, n] = top(m, 1)[0], tot = [...m.values()].reduce((a, b) => a + b, 0); return [k, c !== home && n / tot >= 0.6 ? c : null]; })
      .filter(([, c]) => c).sort((a, b) => a[0] < b[0] ? -1 : 1);
    const trips = [];
    for (const [k, c] of away) {
      const t = new Date(k + 'T12:00').getTime(), last = trips.at(-1);
      if (last && last.c === c && t - last.to <= 2 * 864e5) last.to = t; else trips.push({ c, from: t, to: t });
    }
    const real = trips.filter(x => x.to - x.from >= 864e5);       // at least two days
    for (const x of real) { const days = Math.round((x.to - x.from) / 864e5) + 1;
      ev.push({ t: x.from, text: `${days} days in ${COUNTRY[x.c] || x.c}`, kind: 'trip', w: 2 + days / 7 }); }
    if (real.length) {
      cards.push({ title: 'Trips your apps noticed', type: 'list', anchor: 'feet',
        data: real.slice(-4).reverse().map(x => `${MONTH(x.from)}: ${COUNTRY[x.c] || x.c} (${Math.round((x.to - x.from) / 864e5) + 1} days)`),
        say: `Your apps logged where you connected from: ${real.length} trip${real.length > 1 ? 's' : ''} abroad, most recently ${COUNTRY[real.at(-1).c] || real.at(-1).c} in ${MONTH(real.at(-1).from)}.` });
    }
  }
  // Hinge breaks: long gaps between likes, and the pause button
  const hinge = S.flatMap(s => s.extra.events?.Hinge || []).sort((a, b) => a - b);
  const allT = S.flatMap(s => Object.values(s.extra.events || {}).flat());
  let lastAny = -Infinity; for (const t of allT) if (t > lastAny) lastAny = t;
  if (hinge.length >= 30) {
    for (let i = 1; i < hinge.length; i++) { const gap = hinge[i] - hinge[i - 1];
      if (gap >= 6 * WEEK) ev.push({ t: hinge[i - 1], text: `stopped swiping on Hinge for ${Math.round(gap / WEEK)} weeks (back ${MONTH(hinge[i])})`, kind: 'hinge', w: 3 }); }
    if (lastAny - hinge.at(-1) >= 8 * WEEK) ev.push({ t: hinge.at(-1), text: 'stopped swiping on Hinge and hasn\'t gone back', kind: 'hinge', w: 3.5 });
  }
  const hp = S.find(s => s.extra.hingePause)?.extra.hingePause;
  if (hp && hp[0] && (!hp[1] || hp[1] > hp[0])) ev.push({ t: hp[0], text: hp[1] ? `paused Hinge until ${DAY(hp[1])}` : 'paused Hinge', kind: 'hinge', w: 2.5 });

  // weekly series across all apps (not Hinge): how much, and how late
  // only the stretch every app covers: exports start and end on different dates, and an app's
  // history starting would otherwise look like a sudden jump in use
  // (series covering under six months, like a short Apple Music trial, would shrink the shared window to nothing)
  const spanOK = ts => { let lo = Infinity, hi = -Infinity; for (const t of ts) { if (t < lo) lo = t; if (t > hi) hi = t; } return hi - lo >= 180 * 864e5; };
  const series = S.flatMap(s => Object.entries(s.extra.events || {})).filter(([a, ts]) => a !== 'Hinge' && ts.length >= 100 && spanOK(ts));
  let t0 = -Infinity, t1 = Infinity;
  for (const [, ts] of series) { let lo = Infinity, hi = -Infinity; for (const t of ts) { if (t < lo) lo = t; if (t > hi) hi = t; } t0 = Math.max(t0, lo); t1 = Math.min(t1, hi); }
  const nonHinge = series.flatMap(([, ts]) => ts.filter(t => t >= t0 && t <= t1));
  if (nonHinge.length >= 500 && t1 - t0 >= 20 * WEEK) {
    const nW = Math.floor((t1 - t0) / WEEK) + 1, count = new Array(nW).fill(0), lastPerNight = new Map();
    for (const t of nonHinge) {
      count[Math.floor((t - t0) / WEEK)]++;
      const k = nightKey(t), d = new Date(t), h = (d.getHours() + 18) % 24 + d.getMinutes() / 60;   // hours since 6 AM
      if (!(lastPerNight.get(k) >= h)) lastPerNight.set(k, h);
    }
    const bed = new Array(nW).fill(null).map(() => []);
    for (const [k, h] of lastPerNight) { const [y, m, d] = k.split('-').map(Number), w = Math.floor((new Date(y, m, d, 20).getTime() - t0) / WEEK); if (w >= 0 && w < nW) bed[w].push(h); }
    const med = a => a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null;
    const bedW = bed.map(med);
    const W = 8, mean = a => { const v = a.filter(x => x != null); return v.length >= W / 2 ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    // strongest shift in bedtime and in volume, at least 8 weeks of data either side
    let bestBed = null, bestVol = null;
    for (let w = W; w <= nW - W; w++) {
      const b0 = mean(bedW.slice(w - W, w)), b1 = mean(bedW.slice(w, w + W));
      if (b0 != null && b1 != null && Math.abs(b1 - b0) >= 1.25 && (!bestBed || Math.abs(b1 - b0) > Math.abs(bestBed.d))) bestBed = { w, d: b1 - b0 };
      const v0 = count.slice(w - W, w).reduce((s, x) => s + x, 0) / W, v1 = count.slice(w, w + W).reduce((s, x) => s + x, 0) / W;
      const r = v0 ? v1 / v0 : 0;
      if (v0 >= 20 && (r >= 1.6 || r <= 0.6) && (!bestVol || Math.abs(Math.log(r)) > Math.abs(Math.log(bestVol.r)))) bestVol = { w, r };
    }
    const clock = h => { const x = (h + 6) % 24, hh = Math.floor(x), mm = Math.round((x - hh) * 60 / 15) * 15; return `${(hh % 12) || 12}${mm ? ':' + String(mm % 60).padStart(2, '0') : ''} ${hh < 12 ? 'AM' : 'PM'}`; };
    if (bestBed) { const w = bestBed.w, b0 = mean(bedW.slice(w - W, w)), b1 = mean(bedW.slice(w, w + W));
      ev.push({ t: t0 + w * WEEK, text: `nights got ${Math.abs(bestBed.d).toFixed(1)} h ${bestBed.d > 0 ? 'later' : 'earlier'} (last app use ${clock(b0)} → ${clock(b1)})`, kind: 'sleep', w: 2 + Math.abs(bestBed.d) }); }
    if (bestVol) ev.push({ t: t0 + bestVol.w * WEEK, text: `app use ${bestVol.r > 1 ? 'jumped' : 'dropped'} ${Math.round(Math.abs(bestVol.r - 1) * 100)}% for two months`, kind: 'volume', w: 2 + Math.abs(Math.log(bestVol.r)) * 2 });
  }
  if (!ev.length) return;
  ev.sort((a, b) => b.t - a.t);
  const show = ev.slice(0, 4);
  const big = [...ev].sort((a, b) => b.w - a.w)[0];
  cards.push({ title: 'Life events in your data', type: 'list', anchor: 'chest', data: show.map(e => `${MONTH(e.t)}: ${e.text}`),
    say: `Your apps can date the big moments. Biggest: in ${MONTH(big.t)} ${({ trip: 'you spent ', hinge: 'you ', sleep: 'your ', volume: 'your ' })[big.kind]}${big.text}. ${ev.length} shift${ev.length > 1 ? 's' : ''} found in all.` });
}

// ---------- 4c. what late nights cost: sleep logged by a watch vs app use after midnight ----------
// extra.sleep = [[fell asleep, woke, minutes asleep], ...] (Apple Health)
function sleepCost(S, cards) {
  const sleep = S.flatMap(s => s.extra.sleep || []);
  if (sleep.length < 20) return;
  // things you did on any app after midnight, by night (Apple Music counts; the watch itself doesn't)
  const late = tally();
  for (const s of S) for (const [app, ts] of Object.entries(s.extra.events || {})) for (const t of ts) if (afterMidnight(t)) add(late, nightKey(t), 1);
  const apps = tally();
  for (const s of S) for (const [app, ts] of Object.entries(s.extra.events || {})) for (const t of ts) if (afterMidnight(t)) add(apps, app);
  // nights ranked by how much you did after midnight: latest third vs earliest third
  const ranked = sleep.map(([bed, , mins]) => [late.get(nightKey(bed - 2 * 36e5)) || 0, bed, mins]).sort((a, b) => a[0] - b[0]);
  const third = Math.floor(ranked.length / 3), off = ranked.slice(0, third).map(r => r.slice(1)), on = ranked.slice(-third).map(r => r.slice(1));
  if (third < 10) return;
  const avgH = a => a.reduce((s, [, m]) => s + m, 0) / a.length / 60;
  const bedMin = a => { const v = a.map(([b]) => { const d = new Date(b); return ((d.getHours() + 12) % 24) * 60 + d.getMinutes() - 720; }).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
  const clock = m => { const x = (m + 1440) % 1440, h = Math.floor(x / 60), mm = Math.round(x % 60 / 15) * 15; return `${(h % 12) || 12}${mm ? ':' + String(mm % 60).padStart(2, '0') : ''} ${h < 12 ? 'AM' : 'PM'}`; };
  const d = avgH(off) - avgH(on), who = top(apps, 2).map(([a]) => a).join(' and ');
  cards.push({ title: 'What late nights cost', type: 'fact', anchor: 'head', big: d > 0.1 ? `−${d.toFixed(1)} h` : 'No change',
    small: d > 0.1 ? `sleep on nights you're on your phone after midnight.` : 'in sleep on late phone nights.',
    say: d > 0.1 ? `On your ${fmt(on.length)} latest phone nights (mostly ${who} after midnight), your watch logged ${avgH(on).toFixed(1)} h of sleep (asleep around ${clock(bedMin(on))}) vs ${avgH(off).toFixed(1)} h otherwise.`
                 : `Your watch shows about the same sleep whether or not you're on your phone after midnight (${avgH(on).toFixed(1)} h vs ${avgH(off).toFixed(1)} h).` });
}

// ---------- 5. attention: hours, who chose it, how many ads ----------
function attention(S, cards) {
  const hrs = S.map(s => [s.name, s.extra.attention?.hours]).filter(([, h]) => h > 1).map(([n, h]) => [n, Math.round(h)]);
  const yt = S.find(s => s.extra.attention?.videos)?.extra.attention.videos;
  if (hrs.length) {
    const sum = hrs.reduce((a, [, h]) => a + h, 0);
    cards.push({ title: 'Hours they logged', type: 'bars', anchor: 'eyes', unit: 'hours', data: hrs,
      say: `Your apps logged ${fmt(sum)} hours of you listening and watching: ${fmt(sum / 24)} full days${yt ? `, plus ${fmt(yt)} YouTube videos` : ''}.` });
  }
  const ch = S.map(s => [s.name, s.extra.attention?.chosen, s.extra.attention?.chosenWhat]).filter(([, v]) => v != null);
  if (ch.length >= 2) {
    const avg = Math.round(ch.reduce((a, [, v]) => a + v, 0) / ch.length);
    cards.push({ title: 'Chosen for you', type: 'bars', anchor: 'head', unit: '%', data: ch.map(([n, v]) => [n, v]),
      say: `About ${avg}% of what you consume was put in front of you by an algorithm. ${ch.map(([n, v, w]) => `${n}: ${v}% ${w}`).join('. ')}.` });
  }
  const ads = S.map(s => [s.name, s.extra.attention?.ads, s.extra.attention?.adBase, s.extra.attention?.adBaseWhat]).filter(([, a, b]) => a && b);
  if (ads.length) {
    cards.push({ title: 'Ad load', type: 'bars', anchor: 'eyes', unit: 'ads per 100', data: ads.map(([n, a, b]) => [n, Math.round(100 * a / b)]),
      say: ads.map(([n, a, b, w]) => `${n} shows you ${fmt(100 * a / b)} ads for every 100 ${w}`).join('; ') + '.' });
  }
}
