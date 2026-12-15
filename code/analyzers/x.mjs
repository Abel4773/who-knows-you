// X (Twitter) analyzer: reads the "Download an archive of your data" zip (data/*.js files).
//   personalization.js  what X decided about you: interests, gender, age range, audiences
//   ad-impressions.js   every ad shown, who paid, and the targeting that matched you
//   tweets.js           only the time of each post (the text is not shown anywhere)
//   follower.js / following.js   counted only
// Direct messages are never read.
import { readYTD, tally, add, top, hours, hourLabel, peakOf, fmt, pct, when, afterMidnightShare } from './common.mjs';

const FILES = /^(personalization|ad-impressions|ad-engagements|tweets?|tweets-part\d+|like|follower|following|account)\.js$/i;

export default {
  id: 'x',
  name: 'X',
  color: '#8ecdf7',
  how: 'X: Settings > Your account > Download an archive of your data. X emails a link within a few days; drop the zip here.',
  accepts: f => FILES.test(f.name),

  async analyze(files) {
    const cards = [], bio = [];
    let records = 0;
    const read = async re => { const out = []; for (const f of files.filter(f => re.test(f.name))) { try { const j = await readYTD(f.path); if (Array.isArray(j)) out.push(...j); } catch {} } return out; };

    // ---- what X decided about you
    const p13n = (await read(/^personalization\.js$/i))[0]?.p13nData || {};
    const interests = (p13n.interests?.interests || []).filter(i => i && !i.isDisabled).map(i => i.name).filter(Boolean);
    const gender = p13n.demographics?.genderInfo?.gender, age = [].concat(p13n.inferredAgeInfo?.age || []).join(', ');
    const langs = (p13n.demographics?.languages || []).filter(l => !l.isDisabled).map(l => l.language);
    const aa = p13n.interests?.audienceAndAdvertisers || {}, nAud = +aa.numAudiences || 0, lookalike = aa.lookalikeAdvertisers || [];
    records += interests.length;
    if (gender || age) {
      cards.push({ title: 'Who X thinks you are', type: 'fact', anchor: 'head', big: age || gender,
        small: [gender, langs.length ? `speaks ${langs.join(', ')}` : ''].filter(Boolean).join(' · '),
        say: `X has guessed ${[gender ? `you're ${gender}` : '', age ? `aged ${age}` : ''].filter(Boolean).join(', ')}${langs.length ? `, speaking ${langs.join(' and ')}` : ''}. You never told it that.` });
    }
    if (interests.length >= 3) {
      cards.push({ title: 'X thinks you like', type: 'list', anchor: 'earL', data: interests.slice(0, 4),
        say: `X lists ${fmt(interests.length)} interests for you, from ${interests[0]} to ${interests.at(-1)}.` });
    }
    if (nAud || lookalike.length) {
      cards.push({ title: 'Audiences you\'re in', type: 'fact', anchor: 'chest', big: fmt(nAud || lookalike.length),
        small: nAud ? 'advertiser audiences have you in them.' : 'brands target people like you.',
        say: `${nAud ? `Advertisers have put you in ${fmt(nAud)} audiences on X.` : ''}${lookalike.length ? ` ${fmt(lookalike.length)} brands, like ${lookalike.slice(0, 2).join(' and ')}, target people "like their customers" using you.` : ''}`.trim() });
    }

    // ---- ads: who paid to reach you, and why it worked
    const adDocs = await read(/^ad-impressions\.js$/i), imps = [];
    for (const d of adDocs) imps.push(...(d?.ad?.adsUserData?.adImpressions?.impressions || []));
    const byAdv = tally(), why = tally(), kw = tally(), adTimes = [];
    for (const i of imps) {
      records++;
      add(byAdv, i.advertiserInfo?.advertiserName || i.advertiserInfo?.screenName);
      const seen = new Set();
      for (const c of i.matchedTargetingCriteria || []) {
        if (!seen.has(c.targetingType)) { add(why, c.targetingType); seen.add(c.targetingType); }
        if (/keyword|conversation|follower look-?alike/i.test(c.targetingType || '')) add(kw, `${c.targetingValue}`.trim());
      }
      const t = when(i.impressionTime); if (t) adTimes.push(+t);
    }
    if (imps.length >= 20) {
      cards.push({ title: 'Who pays to reach you', type: 'bars', anchor: 'handR', unit: 'ads', data: top(byAdv, 5),
        say: `X logged ${fmt(imps.length)} ads shown to you. ${top(byAdv, 1)[0][0]} paid for the most: ${fmt(top(byAdv, 1)[0][1])}.` });
      const reasons = top(new Map([...why].filter(([k]) => !/^(age|locations?|languages?|platforms?|gender)$/i.test(k))), 5);
      const list = [...why].find(([k]) => /^list$|tailored|customer/i.test(k));
      if (reasons.length) cards.push({ title: 'Why ads found you', type: 'bars', anchor: 'eyes', unit: 'ads', data: reasons,
        say: `The most common reason an ad reached you was "${reasons[0][0]}".${list ? ` ${fmt(list[1])} ads came from a customer list a company uploaded with you on it.` : ''}` });
    }
    if (kw.size >= 2) {
      cards.push({ title: 'Words that sold you', type: 'list', anchor: 'earR', data: top(kw, 4).map(([k, n]) => `"${k}" (${fmt(n)})`),
        say: `Advertisers bought the words and accounts you engage with: "${top(kw, 1)[0][0]}" got you shown ${fmt(top(kw, 1)[0][1])} ads.` });
    }

    // ---- your posts: only when
    const tw = await read(/^(tweets?|tweets-part\d+)\.js$/i), hr = hours(), postTimes = [];
    for (const x of tw) { const t = when((x.tweet || x).created_at); if (t) { hr[t.getHours()]++; postTimes.push(+t); records++; } }
    if (postTimes.length >= 20) {
      const pk = peakOf(hr), late = afterMidnightShare(hr);
      cards.push({ title: 'When you post', type: 'line', anchor: 'handL', data: hr, mark: pk, markLabel: hourLabel(pk),
        say: `You've posted ${fmt(postTimes.length)} times; most often around ${hourLabel(pk)}.${late >= 10 ? ` ${late}% after midnight.` : ''}` });
      if (late >= 20) bio.push('Posts after midnight.');
    }
    const fers = (await read(/^follower\.js$/i)).length, fing = (await read(/^following\.js$/i)).length;
    if (fers || fing) {
      records += fers + fing;
      cards.push({ title: 'Follow balance', type: 'bars', anchor: 'feet', unit: 'accounts', data: [['You follow', fing], ['Follow you', fers]],
        say: fing > fers ? `You follow ${fmt(fing)} accounts; ${fmt(fers)} follow you back.` : `${fmt(fers)} accounts follow you and you follow ${fmt(fing)}.` });
    }
    if (interests.length > 40) bio.push('X has a long list on you.');

    const extra = { events: { X: [...postTimes, ...adTimes] }, decided: [...interests, ...[...kw.keys()]], advertisers: [...byAdv.keys()],
      attention: {} };
    return { records, cards, bio, extra };
  },
};
