// Following's display layer: topic > story > angle > report. Read state and
// exactly-once notices keep using followingDesk; nothing here merges or drops
// a report, it only arranges them.
import { articleMatchesTopic, followingText } from './followingDesk.js';
import { groupStoryReports, storyWords } from './storyGrouping.js';

const HOUR = 3_600_000;
/** Allowance for the delay between publication and a search finding it. */
const INDEX_LAG = 6 * HOUR;

/** Short, stable within a topic. Used to recognise a story as it grows. */
export function reportKey(url) {
  let hash = 0x811c9dc5;
  for (const char of String(url)) hash = Math.imul(hash ^ char.codePointAt(0), 0x01000193) >>> 0;
  return hash.toString(36);
}

const rowKey = row => reportKey(row.civicRevision || row.url);

export const STORY_ANGLES = Object.freeze([
  { id: 'news', label: 'News' },
  { id: 'official', label: 'Announcements' },
  { id: 'reaction', label: 'Reaction' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'guide', label: 'Guides & live' },
]);

// Headline-only cues, so each needs to be unambiguous. Order matters.
const ANGLE_CUES = [
  ['guide', /\b(?:live (?:streaming|updates?|score|blog|telecast)|where to watch|how to watch|when and where|dream11|predicted (?:xi|11)|prediction|squads?, schedule|full (?:list|schedule|squads?)|schedule, squads?|date, time|how to (?:apply|check|download|get|use)|step[- ]by[- ]step)\b/i],
  ['analysis', /(?:^(?:opinion|analysis|explained|editorial|column|comment|view)\b\s*[:|]|\b(?:explained|explainer|analysis|decoded|deep dive|key takeaways|takeaways|what (?:it|this|that) means|what we know|here'?s why|the case for|pros and cons|talking points)\b|^(?:why|how|what|who|when|which|can|should|is|are|will|could)\b|\?$)/i],
  ['reaction', /\b(?:reacts?|reacted|reactions?|slam(?:s|med)?(?! \d)|blasts?|hits? out|hits? back|criticis\w*|criticiz\w*|condemns?|condemned|lashes|mocks?|hails?|hailed|praises?|praised|lauds?|congratulat\w*|backlash|outrage|furious|fumes?|questions? (?:decision|move|selection)|trolled|fans|netizens)\b/i],
  ['official', /\b(?:announces?|announced|announcement|confirms?|confirmed|official(?:ly)?|statement|press release|notifies|notified|notification|issues? (?:order|advisory|notice|warning)|unveils?|unveiled|introduc(?:es|ing)|names? squad|declares?|declared|signs? (?:deal|pact|agreement|mou))\b/i],
];

export function reportAngle(title, own = false) {
  if (own) return 'official';
  return ANGLE_CUES.find(([, cue]) => cue.test(String(title || '')))?.[0] || 'news';
}

function topicPhrases(topic) {
  const names = [topic?.query || topic?.name, ...(topic?.options?.includeTerms || [])].join(' OR ');
  return names.split(/\s+OR\s+/i).map(phrase => [...new Set(storyWords(phrase))]).filter(words => words.length);
}

/** A company's or team's own site speaking about itself. */
const isOwnSite = (report, topic) => followingText(report.source) === followingText(topic?.name) || followingText(report.source) === followingText(topic?.query);

/**
 * How closely each report fits the topic. Web search returns pages that never
 * name the topic; keep the ones that clearly belong and set the rest aside.
 */
function relevanceOf(reports, topic) {
  const phrases = topicPhrases(topic);
  const own = new Set(phrases.flat());
  const words = reports.map(report => new Set(storyWords(`${report.title} ${report.summary || ''}`)));
  const direct = reports.map((report, index) => isOwnSite(report, topic) || articleMatchesTopic(report, topic) || phrases.some(phrase => phrase.every(word => words[index].has(word))));
  // Names that keep appearing beside the topic ("Altman" with OpenAI) also count.
  const beside = new Map();
  let named = 0;
  words.forEach((set, index) => { if (direct[index]) { named += 1; set.forEach(word => beside.set(word, (beside.get(word) || 0) + 1)); } });
  const companions = new Set([...beside].filter(([word, count]) => !own.has(word) && word.length > 3 && count >= 4 && count >= named * 0.08).map(([word]) => word));
  return reports.map((_, index) => {
    if (direct[index]) return 'direct';
    // Sports desks shorten names: IND for India, ZIM for Zimbabwe.
    const short = (String(reports[index].title).match(/\b[A-Z]{3}\b/g) || []).map(code => code.toLowerCase());
    const part = Math.max(0, ...phrases.map(phrase => phrase.filter(word => words[index].has(word) || short.some(code => word.startsWith(code))).length / phrase.length));
    return part >= 0.5 || [...words[index]].some(word => companions.has(word)) ? 'related' : 'loose';
  });
}

/** The headline that best stands for the story: shares most with the others. */
function pickLead(reports) {
  if (reports.length === 1) return reports[0];
  const words = reports.map(report => new Set(storyWords(report.title)));
  const seen = new Map();
  words.forEach(set => set.forEach(word => seen.set(word, (seen.get(word) || 0) + 1)));
  const score = index => {
    const set = words[index];
    const shared = [...set].reduce((sum, word) => sum + seen.get(word) - 1, 0) / Math.sqrt(Math.max(5, set.size));
    const angle = reportAngle(reports[index].title);
    return shared * (angle === 'guide' ? 0.4 : angle === 'analysis' ? 0.7 : 1);
  };
  let best = 0;
  let top = -1;
  reports.forEach((_, index) => { const value = score(index); if (value > top) { top = value; best = index; } });
  return reports[best];
}

const cache = new WeakMap();
const latest = new Map();
const groupingKey = topic => JSON.stringify([topic?.query || topic?.name, topic?.options?.includeTerms || [], topic?.options?.excludeTerms || []]);

/** Stories already worked out for these reports, or the topic's previous set. */
export const readyStories = (reports, topic) => { const saved = cache.get(reports); return saved?.key === groupingKey(topic) ? saved.stories : null; };
export const previousStories = topic => { const saved = latest.get(topic.id); return saved?.key === groupingKey(topic) ? saved.stories : null; };

/** Expensive step, remembered for as long as the topic's reports are unchanged. */
export function groupTopicStories(reports, topic) {
  const key = groupingKey(topic);
  const saved = readyStories(reports, topic);
  if (saved) return saved;
  const tier = new Map(relevanceOf(reports, topic).map((value, index) => [reports[index], value]));
  const ignoreWords = [topic?.query || topic?.name || '', ...(topic?.options?.includeTerms || [])];
  // An amended official notice is its own item: folded into the original, a
  // cancelled road closure would still read as closed.
  const notices = reports.filter(row => row.civicRevision).map(row => [row]);
  const stories = [...notices, ...groupStoryReports(reports.filter(row => !row.civicRevision), { ignoreWords })].map(members => {
    const rows = [...members].sort((a, b) => b.publishedAt - a.publishedAt || (a.url < b.url ? -1 : 1));
    const lead = pickLead(rows);
    const illustrated = [lead, ...rows].find(row => row.image);
    const described = [lead, ...rows].find(row => row.summary);
    const tiers = rows.map(row => tier.get(row));
    const angles = STORY_ANGLES.map(angle => ({ ...angle, reports: rows.filter(row => reportAngle(row.title, isOwnSite(row, topic)) === angle.id) })).filter(angle => angle.reports.length);
    const keys = rows.map(rowKey);
    return {
      id: keys.at(-1), keys, title: lead.title, lead, reports: rows, angles,
      image: illustrated?.image || '', summary: described?.summary || '', summarySource: described?.source || '',
      publishers: [...new Set(rows.map(row => row.source))],
      startedAt: rows.at(-1).publishedAt, latestAt: rows[0].publishedAt,
      relevance: tiers.includes('direct') ? 'direct' : tiers.includes('related') ? 'related' : 'loose',
    };
  });
  cache.set(reports, { key, stories });
  if (topic?.id) latest.set(topic.id, { key, stories });
  return stories;
}

const weight = (story, now) => (1 + Math.log2(story.publishers.length)) * Math.pow(0.5, Math.max(0, now - story.latestAt) / (30 * HOUR));

/**
 * Cheap step: where each story stands for this reader. `book` is the topic's
 * entry from followingStoryBook; `isRead` is the app-wide article history.
 */
export function arrangeStories(stories, { book = {}, now = Date.now(), isRead = () => false } = {}) {
  const since = Number(book.since) || 0;
  const marks = book.marks || [];
  const rows = stories.map(story => {
    const mark = findMark(marks, story.keys);
    const fresh = since ? story.reports.filter(row => (row.seenAt || row.publishedAt) > since && row.publishedAt > since - INDEX_LAG)
      : story.reports.filter(row => row.publishedAt > now - 24 * HOUR);
    const openedAt = mark?.openedAt || 0;
    const afterOpening = openedAt ? story.reports.filter(row => (row.seenAt || row.publishedAt) > openedAt && row.publishedAt > openedAt - INDEX_LAG) : [];
    const read = (openedAt > 0 && !afterOpening.length) || (!openedAt && story.reports.some(isRead));
    const section = !fresh.length ? 'earlier' : fresh.length === story.reports.length ? 'new' : 'developing';
    return { ...story, section, read, newReports: openedAt ? afterOpening : section === 'developing' ? fresh : [],
      pinned: Boolean(mark?.pinned), muted: Boolean(mark?.muted), openedAt, score: weight(story, now) };
  }).sort((a, b) => b.pinned - a.pinned || b.score - a.score || (a.id < b.id ? -1 : 1));
  const shown = rows.filter(story => !story.muted && (story.relevance !== 'loose' || story.pinned));
  const pick = section => shown.filter(story => story.section === section);
  return { firstVisit: !since, all: shown, new: pick('new'), developing: pick('developing'), earlier: pick('earlier'),
    muted: rows.filter(story => story.muted), loose: rows.filter(story => !story.muted && !story.pinned && story.relevance === 'loose'),
    unread: shown.filter(story => !story.read && story.section !== 'earlier').length,
    reportCount: stories.reduce((sum, story) => sum + story.reports.length, 0) };
}

/** A story keeps its mark while it shares any report; the largest overlap wins. */
export function findMark(marks, keys) {
  const own = new Set(keys);
  let best = null;
  let overlap = 0;
  for (const mark of marks) {
    const shared = mark.keys.reduce((sum, key) => sum + own.has(key), 0);
    if (shared > overlap) { overlap = shared; best = mark; }
  }
  return best;
}

/** The biggest stories of a period, across topics, without repeating one. */
export function catchUp(topics, desks, { span = 24 * HOUR, now = Date.now(), perTopic = 5 } = {}) {
  const used = new Set();
  return topics.map(topic => {
    const stories = (desks[topic.id]?.all || []).filter(story => story.latestAt > now - span)
      .sort((a, b) => b.publishers.length - a.publishers.length || b.latestAt - a.latestAt)
      .filter(story => !story.keys.some(key => used.has(key))).slice(0, perTopic);
    stories.forEach(story => story.keys.forEach(key => used.add(key)));
    return { topic, stories };
  }).filter(row => row.stories.length);
}

const COMMON_CAPITALS = new Set(['the', 'a', 'an', 'in', 'on', 'at', 'after', 'as', 'why', 'how', 'what', 'live', 'watch']);
/** Turns a long headline into a search that other publishers' reports can match. */
export function headlineQuery(headline) {
  const text = String(headline || '').replace(/[\u2018\u2019]/g, "'");
  const words = text.split(/\s+/).map(word => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '').replace(/'s$/i, '')).filter(Boolean);
  // In Title Case Headlines capitals say nothing about names.
  const titleCase = !words.some(word => word.length > 4 && /^\p{Ll}/u.test(word));
  const names = titleCase ? [] : words.filter((word, index) => /^\p{Lu}/u.test(word) && (index > 0 || /^\p{Lu}\p{Ll}*\p{Lu}/u.test(word)) && !COMMON_CAPITALS.has(word.toLowerCase()));
  const known = new Set();
  const take = [...names, ...words.filter(word => storyWords(word).length && word.length > 3)].filter(word => {
    const key = followingText(word);
    return key && !known.has(key) && known.add(key);
  }).slice(0, titleCase ? 3 : 4);
  return words.filter((word, index) => take.includes(word) && words.indexOf(word) === index).join(' ');
}
