// The Hub's one pipeline: admitted stories in, ordered categories out.
// classify → drop exact copies → group reports of one story → rank.
import { HUB_THIN_COUNT, TAMIL_HARSH_WORDS, hubCategory, isHubCategoryOff, normalizeHubSettings } from '../../config/hubCategories.js';
import { distinctBuzzArticles } from '../buzzArticleDedupe.js';
import { groupStoryReports, storyWords } from '../storyGrouping.js';
import { classifyHubStory, countHubTerms, entertainmentTerms, hasHubTerm } from './hubClassifier.js';

const HOUR = 3_600_000;
// Dedicated desks first: a chess report also carried by a general lane keeps
// the desk's filing. Broad lanes only contribute what nobody else claimed.
export const HUB_LANES = Object.freeze(['tamil-news', 'sports', 'science', 'health', 'gaming', 'entertainment', 'technology', 'business',
  'social', 'chennai', 'trichy', 'local', 'india', 'world']);
const MAX_PER_CATEGORY = 160;
// Existing keyword settings keep working; AI shares the Technology panel.
const KEYWORD_PANEL = { entertainment: 'entertainment', technology: 'technology', ai: 'technology', sports: 'sports' };

const timeOf = story => {
  const raw = story?.publishedAt ?? story?.timestamp ?? story?.date ?? story?.pubDate;
  const number = Number(raw);
  if (Number.isFinite(number) && number > 0) return number < 10_000_000_000 ? number * 1000 : number;
  return Date.parse(raw) || 0;
};

// Showbiz wording that says nothing about which film or person is meant.
const SHOWBIZ = new Set(storyWords(`film films movie movies cinema box office crore rs collection release releases released trailer teaser poster first look song songs album music
  actor actors actress star stars superstar director producer singer rapper celebrity review reaction reacts internet fans fan wedding birthday anniversary marriage dating rumours pics pictures photo photos
  video interview exclusive silence breaks reveals shares recalls opens calls says role cast scene sequel part season series show shows episode award awards festival screening theatre theatres weekend
  gen indian india mumbai delhi bollywood hollywood family wife husband son daughter father mother brother sister old new date budget advance booking bookings success failure`));

/**
 * "Gunmaaster G9" is on no list, but other stories about it name its actors.
 * A story nobody could sort joins the others when they all agree.
 */
function sortByCompany(placed) {
  const namesOf = story => {
    const words = storyWords(story.title);
    return words.slice(1).flatMap((word, index) => (SHOWBIZ.has(word) || SHOWBIZ.has(words[index]) ? [] : [`${words[index]} ${word}`]));
  };
  const homes = new Map();
  const entertainment = placed.filter(story => story.hubCategory === 'entertainment');
  for (const story of entertainment) {
    if (story.hubSub === 'other') continue;
    for (const name of namesOf(story)) homes.set(name, (homes.get(name) || new Set()).add(story.hubSub));
  }
  return placed.map(story => {
    if (story.hubCategory !== 'entertainment' || story.hubSub !== 'other') return story;
    const found = new Set(namesOf(story).flatMap(name => [...(homes.get(name) || [])]));
    return found.size === 1 ? { ...story, hubSub: [...found][0] } : story;
  });
}

/** Every admitted story with its one home. Unplaceable stories are left out. */
export function placeHubStories(lanes, { settings = null, legacyTerms = null } = {}) {
  const terms = entertainmentTerms(settings, legacyTerms);
  const placed = HUB_LANES.flatMap(lane => (Array.isArray(lanes?.[lane]) ? lanes[lane] : []).flatMap(story => {
    const home = classifyHubStory(story, lane, terms);
    return home ? [{ ...story, hubCategory: home.category, hubSub: home.sub }] : [];
  }));
  return sortByCompany(distinctBuzzArticles(placed));
}

/** -1…1 from the reader's boost and mute words for this category. */
export function keywordPreference(text, config) {
  if (!config || config.enabled === false) return 0;
  const net = countHubTerms(text, config.positiveKeywords) * (Number(config.positiveMultiplier) || 0)
    - countHubTerms(text, config.negativeKeywords) * (Number(config.negativeMultiplier) || 0);
  if (Number(config.filterThreshold) > 0 && net < Number(config.filterThreshold)) return -1;
  return Math.max(-1, Math.min(1, net / 6));
}

function toCard(reports, favourites) {
  const newest = [...reports].sort((a, b) => timeOf(b) - timeOf(a));
  const seen = new Set();
  const sources = newest.filter(row => {
    const key = String(row.source || '').toLowerCase();
    return key && !seen.has(key) && seen.add(key);
  });
  // Lead with a pictured report when it is nearly as recent as the newest.
  const latest = timeOf(newest[0]);
  const lead = newest.find(row => row.imageUrl && latest - timeOf(row) <= 6 * HOUR) || newest[0];
  const text = newest.map(row => `${row.title || ''} ${row.summary || ''}`).join(' ');
  return { ...lead, latestAt: latest, sourceCount: Math.max(1, sources.length), sourceNames: sources.map(row => row.source),
    reports: newest, favourite: favourites.find(term => hasHubTerm(text, [term])) || null };
}

function scoreCard(card, category, settings, now) {
  const age = Math.max(0, now - card.latestAt) / HOUR;
  const freshness = 0.5 ** (age / category.halfLifeHours);
  const text = `${card.title || ''} ${card.summary || ''}`;
  return freshness
    + 0.28 * Math.min(2.5, Math.log2(card.sourceCount))
    + 0.35 * keywordPreference(text, settings?.buzz?.[KEYWORD_PANEL[category.id]])
    + (card._buzzRetained ? 0.04 : 0)
    + (card.imageUrl ? 0.04 : 0)
    + (card.favourite ? 0.6 : 0)
    - (category.id === 'tamil-news' && hasHubTerm(card.title, TAMIL_HARSH_WORDS) ? 0.5 : 0);
}

/** Best first, but each repeat of one publisher costs a little more. */
export function spreadPublishers(cards) {
  const left = [...cards].sort((a, b) => b.score - a.score || b.latestAt - a.latestAt);
  const used = new Map();
  const out = [];
  while (left.length) {
    let at = 0;
    let best = -Infinity;
    for (let index = 0; index < left.length; index += 1) {
      if (left[index].score <= best) break; // sorted: nothing below can win
      const value = left[index].score - 0.09 * Math.min(6, used.get(left[index].source) || 0);
      if (value > best) { best = value; at = index; }
    }
    const [card] = left.splice(at, 1);
    used.set(card.source, (used.get(card.source) || 0) + 1);
    out.push(card);
  }
  return out;
}

/**
 * `lanes` must already be through the page's expiry and withdrawal checks.
 * Hidden categories are returned too, marked, so Customise can show counts.
 */
export function buildHubFeed(lanes, { settings = null, legacyTerms = null, now = Date.now() } = {}) {
  const hub = normalizeHubSettings(settings?.hub);
  const placed = placeHubStories(lanes, { settings, legacyTerms });
  const hiddenSubs = new Set(hub.hiddenSubs);
  const categories = hub.order.map(id => {
    const off = isHubCategoryOff(hub, id, settings?.language);
    const category = hubCategory(id);
    const mine = placed.filter(story => story.hubCategory === id);
    const wanted = mine.filter(story => !hiddenSubs.has(`${id}:${story.hubSub}`))
      .sort((a, b) => timeOf(b) - timeOf(a)).slice(0, category.cap || MAX_PER_CATEGORY);
    // Group inside each sub-category, so "final" in chess never meets football.
    const bySub = Map.groupBy ? Map.groupBy(wanted, story => story.hubSub) : wanted.reduce((map, story) => map.set(story.hubSub, [...(map.get(story.hubSub) || []), story]), new Map());
    const cards = [...bySub.values()].flatMap(rows => groupStoryReports(rows.map((row, index) => ({ ...row, publishedAt: timeOf(row), _at: index })))
      .map(group => toCard(group.map(row => rows[row._at]), hub.favourites)))
      .map(card => ({ ...card, score: scoreCard(card, category, settings, now) }));
    const thin = cards.length < HUB_THIN_COUNT;
    return {
      id, label: category.label, icon: category.icon, thin,
      hidden: off || Boolean(category.hideWhenThin && thin),
      switchedOff: off,
      stories: spreadPublishers(cards),
      subs: category.subs.map(sub => ({ ...sub, off: hiddenSubs.has(`${id}:${sub.id}`),
        count: cards.filter(card => card.hubSub === sub.id).length,
        available: mine.filter(story => story.hubSub === sub.id).length })),
    };
  });
  const visible = categories.filter(row => !row.hidden);
  return {
    categories,
    visible,
    favourites: visible.flatMap(row => row.stories.filter(card => card.favourite)).sort((a, b) => b.score - a.score),
    total: visible.reduce((sum, row) => sum + row.stories.length, 0),
  };
}

