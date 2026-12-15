// Spotify analyzer: reads a "Download your data" export (account data and/or extended streaming history).
import { safeJSON, tally, add, top, hours, hourLabel, peakOf, fmt, pct, title } from './common.mjs';

export default {
  id: 'spotify',
  name: 'Spotify',
  color: '#1ec860',
  how: 'spotify.com > Account > Privacy settings > Download your data. Ask for "Account data" and/or "Extended streaming history". It arrives by email as a zip.',
  accepts: f => /\.json$/i.test(f.name),

  async analyze(files) {
    const pick = re => files.filter(f => re.test(f.name));
    const extended = pick(/^Streaming_History_(Audio|Video)_.*\.json$/i);        // full history, has skips
    const basic = pick(/^StreamingHistory(_music)?_?\d+\.json$/i);               // last year only
    const plays = [];                                                             // {t:Date, artist, track, ms}
    let skippedFlag = 0, withSkipFlag = 0, autoplay = 0, withReason = 0;
    const places = [];                                                            // [time, country] from extended history

    if (extended.length) {
      for (const f of extended) for (const r of (await safeJSON(f.path)) || []) {
        if (!r.master_metadata_track_name) continue;                              // podcasts/videos
        plays.push({ t: new Date(r.ts), artist: r.master_metadata_album_artist_name, track: r.master_metadata_track_name, ms: r.ms_played || 0 });
        if (r.skipped != null) { withSkipFlag++; if (r.skipped) skippedFlag++; }
        if (r.reason_start) { withReason++; if (/autoplay|^remote$/i.test(r.reason_start)) autoplay++; }
        if (r.conn_country && r.ts) places.push([+new Date(r.ts), r.conn_country]);
      }
    } else {
      for (const f of basic) for (const r of (await safeJSON(f.path)) || []) {
        if (!r.artistName && !r.trackName) continue;
        // endTime is UTC "YYYY-MM-DD HH:MM"
        plays.push({ t: new Date(r.endTime.replace(' ', 'T') + ':00Z'), artist: r.artistName, track: r.trackName, ms: r.msPlayed || 0 });
      }
    }

    let inferences = [];
    const inf = pick(/^Inferences\.json$/i)[0];
    if (inf) { const j = (await safeJSON(inf.path)) || {}; inferences = (j.inferences || []).map(cleanInference).filter(Boolean); }
    let saved = 0;
    const lib = pick(/^YourLibrary\.json$/i)[0];
    if (lib) { const j = (await safeJSON(lib.path)) || {}; saved = (j.tracks || []).length; }

    const cards = [], bio = [];
    const records = plays.length + inferences.length + saved;
    // shared with the cross-app step in links.mjs (never sent to the page)
    const extra = { events: { Spotify: plays.map(p => +p.t).filter(Number.isFinite) }, decided: inferences, attention: {}, places };
    if (!plays.length && !inferences.length) return { records, cards, bio, extra };

    if (plays.length) {
      const byArtist = tally(), byTrack = tally(), hr = hours();
      let total = 0, night = 0, quick = 0, first = Infinity; const nightArt = tally();
      for (const p of plays) {
        if (isNaN(p.t)) continue;
        add(byArtist, p.artist, p.ms); add(byTrack, `${p.track}\u0000${p.artist}`, 1);
        const h = p.t.getHours(); hr[h] += p.ms; total += p.ms;
        if (h >= 23 || h < 4) night += p.ms;
        if (p.ms < 30000) quick++;
        if (h < 4) add(nightArt, p.artist, p.ms);
        first = Math.min(first, p.t.getTime());
      }
      const H = ms => ms / 3.6e6;
      const artists = top(byArtist, 5);
      if (artists.length) {
        cards.push({ title: 'Top artists', type: 'bars', anchor: 'earL', unit: 'hrs',
          data: artists.map(([a, ms]) => [a, Math.round(H(ms))]),
          say: `Spotify logged ${fmt(H(artists[0][1]))} hours of ${artists[0][0]}. That's your #1.` });
        bio.push(`Mostly ${artists[0][0]}.`);
      }
      const pk = peakOf(hr);
      cards.push({ title: 'When you listen', type: 'line', anchor: 'earR', data: hr.map(v => Math.round(H(v) * 10) / 10), mark: pk, markLabel: hourLabel(pk),
        say: `Your listening peaks at ${hourLabel(pk)}. ${pk >= 22 || pk < 4 ? 'Spotify has you down as a night owl.' : pk < 10 ? 'An early riser, apparently.' : ''}`.trim() });
      const np = pct(night, total);
      if (np >= 12) { cards.push({ title: 'After dark', type: 'fact', anchor: 'eyes', big: `${np}%`, small: 'of your listening happens between 11 PM and 4 AM.', say: `${np}% of everything you play is between 11 PM and 4 AM.` }); bio.push('Night owl.'); }
      else {
        const since = new Date(first).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
        cards.push({ title: 'Time logged', type: 'fact', anchor: 'eyes', big: fmt(H(total)), small: `hours of music logged since ${since}.`, say: `Spotify has ${fmt(H(total))} hours of your listening on file, going back to ${since}.` });
      }
      const sk = withSkipFlag ? pct(skippedFlag, withSkipFlag) : pct(quick, plays.length);
      cards.push({ title: 'Skip rate', type: 'fact', anchor: 'handR', big: `${sk}%`,
        small: withSkipFlag ? 'of the songs you start, you skip.' : 'of the songs you start stop within 30 seconds.',
        say: `You bail on ${sk}% of songs. ${sk > 40 ? 'Hard to please.' : sk < 15 ? 'You let things play.' : ''}`.trim() });
      if (sk > 40) bio.push('Skips a lot.');
      const [tk, n] = top(byTrack, 1)[0] || [];
      if (tk) { const [track, artist] = tk.split('\u0000');
        cards.push({ title: 'On repeat', type: 'fact', anchor: 'head', big: fmt(n), small: `plays of "${track}" by ${artist}.`, say: `You've played "${track}" ${fmt(n)} times. More than anything else.` }); }
      extra.nightArtist = top(nightArt, 1)[0]?.[0];
      extra.attention = { hours: H(total), chosen: withReason >= 200 ? pct(autoplay, withReason) : null, chosenWhat: 'started by autoplay' };

      // music eras: top artist per half-year, merged while the same artist holds on
      const halves = new Map();
      for (const p of plays) { if (isNaN(p.t)) continue; const k = `${p.t.getFullYear()}-${p.t.getMonth() < 6 ? 1 : 2}`; if (!halves.has(k)) halves.set(k, tally()); add(halves.get(k), p.artist, p.ms); }
      const eras = [];
      for (const k of [...halves.keys()].sort()) {
        const [a] = top(halves.get(k), 1)[0] || []; const [y, half] = k.split('-'), lab = `${half === '1' ? 'early' : 'late'} ${y}`;
        if (eras.length && eras.at(-1).artist === a) eras.at(-1).to = lab; else eras.push({ artist: a, from: lab, to: lab });
      }
      if (eras.length >= 2) {
        cards.push({ title: 'Your music eras', type: 'list', anchor: 'earL', data: eras.slice(-4).map(e => `${e.from === e.to ? e.from : `${e.from}–${e.to}`}: ${e.artist}`),
          say: `Your ${eras.at(-2).artist} era gave way to ${eras.at(-1).artist} in ${eras.at(-1).from}.` });
      }
      // songs you come back to at the same time every year
      const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const tm = new Map();
      for (const p of plays) {
        if (isNaN(p.t)) continue; const k = `${p.track}\u0000${p.artist}`;
        if (!tm.has(k)) tm.set(k, { n: 0, months: tally(), ym: new Set() });
        const o = tm.get(k); o.n++; add(o.months, p.t.getMonth()); o.ym.add(`${p.t.getFullYear()}:${p.t.getMonth()}`);
      }
      const seasonal = [];
      for (const [k, o] of tm) {
        if (o.n < 12) continue; const [m, c] = top(o.months, 1)[0];
        const years = [...o.ym].filter(x => x.endsWith(':' + m)).length;
        if (years >= 2 && c / o.n >= 0.45) seasonal.push([k.split('\u0000')[0], MON[m], c]);
      }
      if (seasonal.length) {
        seasonal.sort((a, b) => b[2] - a[2]);
        cards.push({ title: 'Every year, same time', type: 'list', anchor: 'earR', data: seasonal.slice(0, 4).map(([t, m]) => `${m}: ${t}`),
          say: `Every ${seasonal[0][1]} you come back to "${seasonal[0][0]}".` });
      }
      // decided in under ten seconds (extended history has real play lengths)
      if (withSkipFlag) {
        const ten = plays.filter(p => p.ms < 10000).length;
        cards.push({ title: 'Ten-second verdict', type: 'fact', anchor: 'earR', big: `${pct(ten, plays.length)}%`, small: 'of the songs you start, you kill within 10 seconds.',
          say: `You decide in under ten seconds on ${pct(ten, plays.length)}% of the songs you start.` });
      }
    }
    if (inferences.length) {
      cards.push({ title: 'Spotify thinks you are', type: 'list', anchor: 'chest', data: inferences.slice(0, 5),
        say: `Spotify's ad profile files you under ${inferences.length} labels, like "${inferences[0]}"${inferences[1] ? ` and "${inferences[1]}"` : ''}.` });
    }
    return { records, cards, bio, extra };
  },
};

// "1P_Custom_Dog Owners" / "3P_Fitness_Enthusiasts" -> "Dog Owners" / "Fitness Enthusiasts"
function cleanInference(s) {
  if (typeof s !== 'string') return null;
  let t = s.replace(/^\d?P_/, '').replace(/^(Custom|Audience|Segment)_/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || /\b[0-9a-f]{8,}\b/i.test(t) || /^\d+$/.test(t)) return null;
  return t.length > 40 ? t.slice(0, 38) + '…' : title(t);
}
