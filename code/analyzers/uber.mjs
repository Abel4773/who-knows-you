// Uber analyzer: reads the personal data download (a zip of CSVs).
//   Rider/trips_data.csv          rides: city, request time, fare (addresses are not shown)
//   Eats/eats_order_details.csv   one row per item ordered; rows from one order share time + restaurant
import { readCSV, tally, add, top, hours, hourLabel, peakOf, fmt, pct, when, afterMidnightShare } from './common.mjs';

const CITY_CC = { london: 'GB', manchester: 'GB', birmingham: 'GB', bristol: 'GB', leeds: 'GB', glasgow: 'GB', edinburgh: 'GB', liverpool: 'GB',
  barcelona: 'ES', madrid: 'ES', paris: 'FR', amsterdam: 'NL', berlin: 'DE', lisbon: 'PT', rome: 'IT', milan: 'IT', dublin: 'IE', 'new york': 'US' };

export default {
  id: 'uber',
  name: 'Uber',
  color: '#3ccf8e',
  how: 'Uber: help.uber.com > Account and payment > Request a copy of your personal data (or myprivacy.uber.com). Download the zip and drop it here.',
  accepts: f => /^(trips_data(-\d+)?|eats_order_details(-\d+)?)\.csv$/i.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;
    const rows = async re => { const out = []; for (const f of files.filter(f => re.test(f.name))) { try { out.push(...await readCSV(f.path)); } catch {} } return out; };

    // ---- rides
    const trips = (await rows(/^trips_data/i)), hr = hours(), rideT = [], cities = tally(), spend = tally(), places = [];
    let done = 0;
    for (const r of trips) {
      records++;
      if (!/complet/i.test(r['trip or order status'] || 'completed')) continue;
      done++;
      const t = when(r['request time']); add(cities, r.city);
      if (t) { hr[t.getHours()]++; rideT.push(+t); const cc = CITY_CC[(r.city || '').toLowerCase()]; if (cc) places.push([+t, cc]); }
      const fare = parseFloat(r['fare amount']); if (fare > 0) add(spend, r['fare currency'] || '', fare);
    }
    if (done) {
      const money = top(spend, 2).map(([c, v]) => `${sym(c)}${fmt(v)}`).join(' + ');
      cards.push({ title: 'Your Uber rides', type: 'fact', anchor: 'feet', big: fmt(done), small: money ? `rides, ${money} in fares.` : 'completed rides.',
        say: `Uber has logged ${fmt(done)} rides${money ? ` costing ${money}` : ''}, in ${cities.size} cit${cities.size > 1 ? 'ies' : 'y'}.` });
      if (done >= 15) {
        const pk = peakOf(hr), late = afterMidnightShare(hr);
        cards.push({ title: 'When you ride', type: 'line', anchor: 'legs', data: hr, mark: pk, markLabel: hourLabel(pk),
          say: late >= 20 ? `${late}% of your Uber rides are booked between midnight and 4 AM: the ride home.` : `Most of your rides are booked around ${hourLabel(pk)}.` });
        if (late >= 30) bio.push('Gets the Uber home.');
      }
      if (cities.size >= 2) cards.push({ title: 'Cities you rode in', type: 'bars', anchor: 'handL', unit: 'rides', data: top(cities, 5),
        say: `You've taken Ubers in ${cities.size} cities; outside ${top(cities, 1)[0][0]}, mostly ${top(cities, 2)[1][0]}.` });
    }

    // ---- Eats
    const items = await rows(/^eats_order_details/i), orders = new Map(), places2 = tally(), dishes = tally();
    for (const r of items) {
      records++;
      if (/cancel|fail|refund/i.test(r['order status'] || '')) continue;
      const k = `${r['order time']}|${r.restaurant}`;
      if (!orders.has(k)) orders.set(k, { t: when(r['order time']), rest: r.restaurant, price: parseFloat(r['order price']) || 0, cur: r.currency || '' });
      add(dishes, r['item name']);
    }
    const O = [...orders.values()].filter(o => o.t), ohr = hours();
    for (const o of O) { ohr[o.t.getHours()]++; add(places2, o.rest); }
    if (O.length) {
      const late = O.filter(o => o.t.getHours() < 4 || o.t.getHours() >= 23).length, total = O.reduce((s, o) => s + o.price, 0);
      cards.push({ title: 'Late-night food', type: 'fact', anchor: 'chest', big: `${pct(late, O.length)}%`,
        small: `of your ${fmt(O.length)} Uber Eats orders came after 11 PM.`,
        say: `${fmt(late)} of your ${fmt(O.length)} Uber Eats orders were placed after 11 PM${total ? `. In all you've spent ${sym(O[0].cur)}${fmt(total)}` : ''}.` });
      if (pct(late, O.length) >= 40) bio.push('Eats at midnight.');
      cards.push({ title: 'Your usual order', type: 'list', anchor: 'handR', data: top(dishes, 4).map(([k, n]) => `${k} (${fmt(n)})`),
        say: `Your most-ordered place is ${top(places2, 1)[0][0]} (${fmt(top(places2, 1)[0][1])} orders), and you've ordered ${top(dishes, 1)[0][0].toLowerCase()} ${fmt(top(dishes, 1)[0][1])} times.` });
    }

    const extra = { events: { Uber: rideT, 'Uber Eats': O.map(o => +o.t) }, decided: [], advertisers: [], places, attention: {} };
    return { records, cards, bio, extra };
  },
};

const sym = c => ({ GBP: '£', EUR: '€', USD: '$' })[String(c).toUpperCase()] || (c ? c + ' ' : '');
