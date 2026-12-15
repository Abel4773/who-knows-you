// Hinge analyzer: reads the "Download my data" export (matches.json, user.json).
// matches.json is a list; each entry is one person, with optional lists:
//   like (you liked them), match, block (removed), chats (messages), we_met
// Classification (from open-source Hinge parsers):
//   like + match  -> you liked first, matched       match only   -> they liked first, you matched
//   like only     -> you liked, no match             match + block -> matched, later removed
//   neither like nor match -> someone who liked you that went nowhere
// Message text is never read: only how many chats exist and when.
import { safeJSON, tally, add, top, hours, hourLabel, peakOf, fmt, pct } from './common.mjs';

export default {
  id: 'hinge',
  name: 'Hinge',
  color: '#a78bfa',
  how: 'Hinge app > Settings > Download my data (near the bottom). Hinge emails a link; download the zip and drop it here.',
  accepts: f => /^(matches|user)\.json$/i.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;
    const mf = files.find(f => /^matches\.json$/i.test(f.name)), uf = files.find(f => /^user\.json$/i.test(f.name));
    const M = mf ? arr(await safe(mf)) : [];
    const user = uf ? await safe(uf) : null;

    let sent = 0, sentMatched = 0, theyFirst = 0, removed = 0, silent = 0, met = 0, wentNowhere = 0, withComment = 0;
    const removeDays = [], hr = hours(), day = tally(), likeTimes = [];
    for (const e of M) {
      if (!e || typeof e !== 'object') continue;
      records++;
      const like = list(e.like), match = list(e.match), block = list(e.block), chats = list(e.chats), weMet = list(e.we_met);
      if (like.length) {
        sent++;
        const t = when(like[0].timestamp);
        if (t) { hr[t.getHours()]++; add(day, t.toISOString().slice(0, 10)); likeTimes.push({ t: +t, matched: match.length > 0 }); }
        // a like sent with a comment: only check that one exists, never read it
        if (like.some(l => list(l.like).some(x => x && typeof x.comment === 'string' && x.comment.trim()))) withComment++;
      }
      if (match.length) {
        if (like.length) sentMatched++; else theyFirst++;
        if (!chats.length) silent++;
        if (block.length) {
          removed++;
          const a = when(match[0].timestamp), b = when(block[0].timestamp);
          if (a && b && b >= a) removeDays.push((b - a) / 864e5);
        }
      } else if (!like.length) wentNowhere++;
      if (weMet.some(w => yes(w.did_meet_subject))) met++;
    }
    const matches = sentMatched + theyFirst;

    if (sent) {
      cards.push({ title: 'Your match rate', type: 'fact', anchor: 'chest', big: `${pct(sentMatched, sent)}%`,
        small: `of the ${fmt(sent)} likes you sent became a match.`,
        say: `You sent ${fmt(sent)} likes and ${fmt(sentMatched)} turned into matches: ${pct(sentMatched, sent)}%.` });
    }
    if (matches) {
      cards.push({ title: 'Who made the first move', type: 'bars', anchor: 'handR', unit: 'matches', data: [['You', sentMatched], ['Them', theyFirst]],
        say: theyFirst > sentMatched ? `${pct(theyFirst, matches)}% of your matches started with them liking you first.`
                                     : `You made the first move in ${pct(sentMatched, matches)}% of your matches.` });
    }
    if (sent >= 20) {
      const pk = peakOf(hr), late = pct(hr.slice(22).concat(hr.slice(0, 3)).reduce((a, b) => a + b, 0), sent);
      cards.push({ title: 'When you swipe', type: 'line', anchor: 'eyes', data: hr, mark: pk, markLabel: hourLabel(pk),
        say: `You send most of your likes around ${hourLabel(pk)}.${late >= 20 ? ` ${late}% go out after 10 PM.` : ''}` });
      const busiest = top(day, 1)[0];
      if (busiest && busiest[1] >= 8) bio.push('Swipes in bursts.');
    }
    if (matches) {
      cards.push({ title: 'Matches you never messaged', type: 'fact', anchor: 'handL', big: fmt(silent),
        small: `of your ${fmt(matches)} matches have no message from you.`,
        say: `${fmt(silent)} of your ${fmt(matches)} matches (${pct(silent, matches)}%) never got a single message from you.` });
    }
    if (removed) {
      const med = removeDays.sort((a, b) => a - b)[Math.floor(removeDays.length / 2)];
      cards.push({ title: 'Matches you removed', type: 'fact', anchor: 'handR', big: fmt(removed),
        small: med != null ? `matches unmatched, usually ${med < 1 ? 'within a day' : `after ${Math.round(med)} days`}.` : 'matches unmatched later.',
        say: `You removed ${fmt(removed)} matches${med != null ? `, usually ${med < 1 ? 'within a day' : `${Math.round(med)} days in`}` : ''}.` });
    }
    if (met) {
      cards.push({ title: 'Dates', type: 'fact', anchor: 'feet', big: fmt(met), small: 'times you told Hinge you met up.',
        say: `You told Hinge you met ${fmt(met)} of your matches in person${matches ? ` (${pct(met, matches)}% of matches)` : ''}.` });
    }
    if (wentNowhere >= 5) {
      cards.push({ title: 'Likes that went nowhere', type: 'fact', anchor: 'chest', big: fmt(wentNowhere),
        small: 'people liked you and it never became a match.',
        say: `${fmt(wentNowhere)} people liked you and it went nowhere.` });
    }
    // what you told Hinge about yourself (user.json > profile)
    const prof = user && typeof user === 'object' ? user.profile : null;
    if (prof && typeof prof === 'object') {
      const told = [];
      for (const [k, label] of PROFILE) {
        const v = show(prof[k]);
        if (v) { told.push(`${label}: ${v}`); records++; }
      }
      if (told.length >= 2) {
        cards.push({ title: 'What Hinge has on file', type: 'list', anchor: 'head', data: told,
          say: `Hinge holds ${told.length} personal details you gave it, including ${told.slice(0, 2).map(s => s.split(':')[0].toLowerCase()).join(' and ')}.` });
      }
    }
    // your first month on Hinge vs your last three months
    if (likeTimes.length >= 60) {
      likeTimes.sort((a, b) => a.t - b.t);
      const t0 = likeTimes[0].t, t1 = likeTimes.at(-1).t;
      if (t1 - t0 > 150 * 864e5) {
        const first = likeTimes.filter(x => x.t < t0 + 30 * 864e5), last = likeTimes.filter(x => x.t > t1 - 90 * 864e5);
        const perWk = (a, days) => a.length / (days / 7), rate = a => pct(a.filter(x => x.matched).length, a.length);
        const w0 = perWk(first, 30), w1 = perWk(last, 90);
        if (first.length >= 10 && last.length >= 10) cards.push({ title: 'Hinge: then vs now', type: 'bars', anchor: 'chest', unit: 'likes/week',
          data: [['First month', Math.round(w0)], ['Last 3 months', Math.round(w1)]],
          say: `In your first month you sent ${fmt(w0)} likes a week (${rate(first)}% matched). Lately it's ${fmt(w1)} a week (${rate(last)}% matched).` });
      }
    }
    if (matches && silent / matches > 0.5) bio.push('Matches, then goes quiet.');
    if (sent && sentMatched / sent < 0.1) bio.push('Likes generously on Hinge.');
    if (withComment && sent && withComment / sent > 0.4) bio.push('Comments on likes.');
    // shared with the cross-app step in links.mjs (never sent to the page)
    const acc = user && typeof user === 'object' ? user.account || {} : {};
    const extra = { events: { Hinge: likeTimes.map(x => x.t) }, decided: [], attention: {},
      hingePause: [when(acc.last_pause_time), when(acc.last_unpause_time)].map(d => d ? +d : null), hingeSignup: when(acc.signup_time) ? +when(acc.signup_time) : null };
    return { records, cards, bio, extra };
  },
};

const PROFILE = [['dating_intention', 'Looking for'], ['relationship_types', 'Relationship type'], ['religions', 'Religion'], ['politics', 'Politics'],
  ['drinking', 'Drinking'], ['smoking', 'Smoking'], ['marijuana', 'Marijuana'], ['drugs', 'Drugs'], ['family_plans', 'Family plans'], ['children', 'Children'],
  ['ethnicities', 'Ethnicity'], ['job_title', 'Job'], ['education_attained', 'Education'], ['hometowns', 'Hometown'], ['height_centimeters', 'Height (cm)']];
const NOPE = /^(prefer not to say|open to all|none|null|undefined|unknown)$/i;
function show(v) {
  if (Array.isArray(v)) v = v.filter(x => typeof x === 'string' || typeof x === 'number').join(', ');
  if (typeof v === 'number') v = String(v);
  if (typeof v !== 'string') return '';
  v = v.trim(); return v && !NOPE.test(v) ? (v.length > 28 ? v.slice(0, 27) + '…' : v) : '';
}
const safe = f => safeJSON(f.path);
const arr = j => Array.isArray(j) ? j : (j && typeof j === 'object' ? Object.values(j).find(Array.isArray) || [] : []);
const list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : (v && typeof v === 'object' ? [v] : []);
const yes = v => v === true || /^(yes|true)$/i.test(String(v ?? ''));
// Hinge writes "2024-05-01 21:32:11" (sometimes with fractions) and no time zone: read it as UTC.
function when(s) {
  if (typeof s !== 'string') return null;
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s.replace(' ', 'T') : s.replace(' ', 'T') + 'Z';
  const d = new Date(iso); return isNaN(d) ? null : d;
}
