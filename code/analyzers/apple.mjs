// Apple analyzer: two separate downloads.
//   privacy.apple.com > Apple Media Services information:
//     Apple Music Play Activity.csv, Apple Music - Play History Daily Tracks.csv
//   iPhone Health app > profile picture > Export All Health Data: export.zip > apple_health_export/export.xml
//     read line by line (it can be gigabytes); only sleep and step records are used.
// If Apple's zip holds more zips inside, unzip the outer one first and drop the inner ones here.
import { readCSV, tally, add, top, hours, hourLabel, peakOf, fmt, pct, when, eachLine } from './common.mjs';

export default {
  id: 'apple',
  name: 'Apple',
  color: '#f47a9a',
  how: 'Apple Music: privacy.apple.com > Get a copy of your data > Apple Media Services. Health: Health app > your picture > Export All Health Data. Drop both zips here.',
  accepts: f => /^apple music play activity\.csv$/i.test(f.name) || /^apple music - play history daily tracks\.csv$/i.test(f.name) || /^export\.xml$/i.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;

    // ---- Apple Music
    const artists = tally(), times = [];
    let ms = 0, skips = 0, plays = 0;
    for (const f of files.filter(f => /play activity\.csv$/i.test(f.name))) for (const r of await readCSV(f.path).catch(() => [])) {
      const t = when(r['event start timestamp']), dur = +r['play duration milliseconds'] || 0; if (!t) continue;
      plays++; records++; times.push(+t); ms += dur;
      add(artists, r['artist name'], dur / 36e5);
      if (/skip/i.test(r['end reason type'] || '')) skips++;
    }
    if (!plays) for (const f of files.filter(f => /daily tracks\.csv$/i.test(f.name))) for (const r of await readCSV(f.path).catch(() => [])) {
      const n = +r['play count'] || 0, d = String(r['date played'] || ''); plays += n; skips += +r['skip count'] || 0; ms += +r['play duration milliseconds'] || 0; records++;
      add(artists, (r['track description'] || '').split(' - ')[0], (+r['play duration milliseconds'] || 0) / 36e5);
      if (/^\d{8}$/.test(d)) for (const h of String(r.hours || '').split(',').map(Number).filter(Number.isFinite)) times.push(new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6), h).getTime());
    }
    if (plays) {
      const a = top(artists, 5).filter(([k]) => k).map(([k, h]) => [k, Math.round(h * 10) / 10]);
      if (a.length) cards.push({ title: 'Apple Music top artists', type: 'bars', anchor: 'earL', unit: 'hours', data: a,
        say: `Apple kept ${fmt(plays)} plays (${fmt(ms / 36e5)} hours). ${a[0][0]} was your most-played artist there.` });
      if (skips) cards.push({ title: 'Apple Music skips', type: 'fact', anchor: 'handR', big: `${pct(skips, plays)}%`, small: 'of songs on Apple Music you skipped.',
        say: `You skipped ${pct(skips, plays)}% of the songs you started on Apple Music.` });
    }

    // ---- Apple Health: sleep and steps
    const sleepSeg = [], steps = new Map();
    const attr = (l, k) => { const m = l.match(new RegExp(`\\b${k}="([^"]*)"`)); return m ? m[1] : ''; };
    for (const f of files.filter(f => /^export\.xml$/i.test(f.name))) {
      await eachLine(f.path, l => {
        if (!l.includes('<Record ')) return;
        if (l.includes('HKCategoryTypeIdentifierSleepAnalysis')) {
          const a = when(attr(l, 'startDate')), b = when(attr(l, 'endDate')), v = attr(l, 'value');
          if (a && b) { sleepSeg.push([+a, +b, v]); records++; }
        } else if (l.includes('HKQuantityTypeIdentifierStepCount')) {
          const a = when(attr(l, 'startDate')), v = +attr(l, 'value'); if (a && v > 0) { const k = a.toDateString(); steps.set(k, (steps.get(k) || 0) + v); records++; }
        }
      });
    }
    // group sleep records into nights (keyed by the evening they started; 6 PM -> 6 PM)
    const nightsM = new Map();
    for (const [a, b, v] of sleepSeg) {
      const k = new Date(a - 18 * 36e5).toDateString(), n = nightsM.get(k) || { bed: Infinity, wake: 0, asleep: 0, inBed: 0 };
      if (/Asleep/.test(v)) { n.asleep += (b - a) / 6e4; n.bed = Math.min(n.bed, a); n.wake = Math.max(n.wake, b); }
      else if (/InBed/.test(v)) n.inBed += (b - a) / 6e4;
      nightsM.set(k, n);
    }
    const nights = [...nightsM.values()].map(n => n.asleep ? n : { ...n, asleep: n.inBed }).filter(n => n.asleep >= 120 && n.bed < Infinity);
    if (nights.length >= 14) {
      const avgH = nights.reduce((s, n) => s + n.asleep, 0) / nights.length / 60;
      const bedHr = hours(); for (const n of nights) bedHr[new Date(n.bed).getHours()]++;
      const pk = peakOf(bedHr), short = nights.filter(n => n.asleep < 360).length, late = nights.filter(n => { const h = new Date(n.bed).getHours(); return h >= 2 && h < 12; }).length;
      cards.push({ title: 'Your sleep, logged', type: 'fact', anchor: 'head', big: `${avgH.toFixed(1)} h`,
        small: `average a night over ${fmt(nights.length)} nights; ${fmt(short)} under 6 hours.`,
        say: `Your watch logged ${fmt(nights.length)} nights: ${avgH.toFixed(1)} hours asleep on average, and ${fmt(short)} nights under six hours.` });
      cards.push({ title: 'When you fall asleep', type: 'line', anchor: 'eyes', data: bedHr, mark: pk, markLabel: hourLabel(pk),
        say: `You usually fall asleep around ${hourLabel(pk)}.${late ? ` On ${fmt(late)} nights it wasn't until after 2 AM.` : ''}` });
      if (late / nights.length > 0.2) bio.push('Asleep after 2 AM, often.');
    }
    if (steps.size >= 14) {
      const vals = [...steps.values()], avg = vals.reduce((a, b) => a + b, 0) / vals.length, best = [...steps].sort((a, b) => b[1] - a[1])[0];
      cards.push({ title: 'Steps', type: 'fact', anchor: 'feet', big: fmt(avg), small: `steps a day on average. Best: ${fmt(best[1])}.`,
        say: `You average ${fmt(avg)} steps a day. Your biggest day was ${new Date(best[0]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}: ${fmt(best[1])} steps.` });
    }

    const extra = { events: times.length ? { 'Apple Music': times } : {}, decided: [], advertisers: [], attention: ms ? { hours: ms / 36e5 } : {},
      sleep: nights.map(n => [n.bed, n.wake, Math.round(n.asleep)]) };
    return { records, cards, bio, extra };
  },
};
