import rules from '../../config/upahead_content_rules.json' with { type: 'json' };

const RELEASE_HEADLINE = new RegExp(rules.releaseHeadline, 'i');
const PROMOTIONAL = new RegExp(rules.promotionalMaterial, 'gi');
const RELEASE_LIST = new RegExp(rules.releaseList, 'i');
const DELAY = `(?:${rules.postponed.join('|')})`;
const POSTPONED = new RegExp(DELAY, 'i');
const [ASIDES, ELSEWHERE] = [rules.postponedAsides, rules.postponedElsewhere]
  .map(list => new RegExp(list.map(rule => `(?:${rule})`).join('|').replaceAll('{delay}', () => DELAY), 'gi'));

// Same rule as the collector, so copies already stored on a device follow it too.
export function announcesRelease(title) {
  return RELEASE_HEADLINE.test(String(title || '').replace(PROMOTIONAL, ' '));
}

/** Whether a headline says that its own film is postponed, not another one. Same rule as the collector. */
export function postponesRelease(title) {
  const text = String(title || '').replace(ASIDES, ' ');
  const rest = text.replace(ELSEWHERE, ' ');
  return POSTPONED.test(announcesRelease(rest) ? rest : text) && !RELEASE_LIST.test(title);
}

const NO_DATE = Object.fromEntries(['eventStartAt', 'eventEndAt', 'eventDateKey', 'eventDateEndKey', 'eventDateEndExclusiveKey', 'eventDate', 'date',
  'releaseDate', 'planDate', 'datePrecision', 'expiryAt', 'lifecycle'].map(field => [field, null]));

/**
 * A stored story about a postponed film, without the day it should have opened.
 * The collector marks the stories that it has checked and gives them the new day, if there is one.
 */
export function withoutOldReleaseDate(item) {
  if (item.category !== 'movies' || item.sourceGroup === 'tmdb' || item.releaseStatus || !postponesRelease(item.title)) return item;
  // The stored key holds the old day, so the copy could not be matched with its corrected version.
  const { occurrenceKey: _dated, ...story } = item;
  return { ...story, ...NO_DATE, releaseStatus: 'postponed', dateConfidence: 'unknown', upAheadEligible: false, plannerEligible: false };
}

// Words that can stand before "releases" or "movies" when a headline opens with a list, not with a film.
const LISTED = `(?:\\d+(?:st|nd|rd|th)?|a|the|this|these|all|every|full|list|of|here|are|and|more|on|in|from|new|latest|upcoming|top|best|biggest|big|major|must-watch
  |week(?:end)?(?:['’]s)?|today(?:['’]s)?|tomorrow(?:['’]s)?|(?:mon|tues|wednes|thurs|fri|satur|sun)day(?:['’]s)?|month(?:['’]s)?|year(?:['’]s)?|christmas|pongal|diwali|eid|holiday
  |jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?
  |tamil|telugu|malayalam|hindi|kannada|bengali|marathi|english|korean|south|indian|pan-india|bollywood|kollywood|tollywood|mollywood|hollywood|regional
  |ott|theat(?:re|er|rical)|cinema|digital|streaming|web|original|netflix|(?:amazon )?prime(?: video)?|jiohotstar|zee ?5|sony ?liv|sun ?nxt|aha|manorama ?max|apple tv\\+?)`.replace(/\n\s*/g, '');
const LIST_SUBJECT = `(?:${LISTED}[\\s,&/+'’()-]+)*(?:releases|movies|films|shows|titles|series(?=\\s*(?:and|&|to watch|this week|releasing on ott)\\b))\\b`;
const ROUNDUP = new RegExp([
  `^\\W*${LIST_SUBJECT}`,
  `(?:[:|–—]|\\s-)\\s*${LIST_SUBJECT}[^:|–—]*\\b(?:this|the|next) (?:week|weekend|month)\\b`,
  `^\\W*(?:${LISTED}[\\s,&/+'’()-]+)*this week(?:end)?\\b`,
  '\\bwhat to (?:watch|stream)\\b',
].join('|'), 'i');

/** Whether a headline announces a list, such as the week's OTT releases, rather than one film. */
export function isReleaseRoundup(item) {
  return item?.sourceGroup !== 'tmdb' && ROUNDUP.test(item?.title || '');
}
