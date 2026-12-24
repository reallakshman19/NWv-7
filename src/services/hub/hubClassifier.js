import {
  AI_TERMS, BUSINESS_PATHS, BUSINESS_TERMS, ENTERTAINMENT_INDUSTRY_WORDS, ENTERTAINMENT_PATHS, ENTERTAINMENT_TERMS,
  HINDI_TITLE_WORDS, HOLLYWOOD_TRADES, GADGET_TERMS, GAME_TERMS, RETIRED_ENTERTAINMENT_TERMS, SOCIAL_REGION_TERMS, SPACE_TERMS, SPORT_PATHS, SPORT_TERMS, STRONG_TREND_TERMS, TECH_HEADLINE_TERMS, TECH_PATHS, TREND_TERMS, TV_PEOPLE,
  hubCategory,
} from '../../config/hubCategories.js';

const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
const compiled = new Map();

/** Whole-word matcher; `\b` is ASCII-only, so use Unicode letter/number edges. */
function matcher(terms) {
  const list = (Array.isArray(terms) ? terms : []).map(term => String(term || '').trim().toLowerCase()).filter(Boolean);
  if (!list.length) return null;
  const key = list.join('\u0000');
  if (!compiled.has(key)) {
    if (compiled.size > 200) compiled.clear();
    // Tamil joins endings to the word: "கோவை" is also meant in "கோவையில்".
    const whole = term => (/[\u0b80-\u0bff]$/.test(term) ? escape(term) : `${escape(term)}(?![\\p{L}\\p{N}])`);
    compiled.set(key, new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...new Set(list)].sort((a, b) => b.length - a.length).map(whole).join('|')})`, 'giu'));
  }
  return compiled.get(key);
}

export function hasHubTerm(text, terms) {
  const regex = matcher(terms);
  if (!regex) return false;
  regex.lastIndex = 0;
  return regex.test(String(text || ''));
}

export function countHubTerms(text, terms) {
  const regex = matcher(terms);
  if (!regex) return 0;
  return new Set((String(text || '').match(regex) || []).map(hit => hit.toLowerCase())).size;
}

/** Longest name wins: "Vikram Bhatt" is not also the actor "Vikram". */
function countByGroup(text, groups) {
  const found = groups.map(([id, terms]) => {
    const regex = matcher(terms);
    return [id, new Set((regex && String(text || '').match(regex) || []).map(hit => hit.toLowerCase()))];
  });
  const inside = (hit, own) => found.some(([id, hits]) => id !== own && [...hits].some(other => other.length > hit.length && ` ${other} `.includes(` ${hit} `)));
  return Object.fromEntries(found.map(([id, hits]) => [id, [...hits].filter(hit => !inside(hit, id)).length]));
}

const titleOf = story => String(story?.title || story?.headline || '');
const summaryOf = story => String(story?.summary || story?.description || '');

const hostOf = story => { try { return new URL(story?.url || story?.link).hostname; } catch { return ''; } };
// The article slug is wording, not filing, so only folders above it count.
function pathFolders(story) {
  try {
    const parts = new URL(story?.url || story?.link).pathname.toLowerCase().split('/').filter(Boolean);
    return parts.slice(0, -1);
  } catch { return []; }
}
const isGeneralNewsFolder = story => /(^|\.)thehindubusinessline\.com$/.test(hostOf(story)) && pathFolders(story)[0] === 'news';
const folderMatch = (folders, map) => {
  const hit = folders.find(folder => Object.hasOwn(map, folder));
  return hit ? map[hit] : null;
};

/** Built-in terms, minus ones the user removed, plus ones the user added. */
export function entertainmentTerms(settings, legacyDefaults = null) {
  const saved = settings?.buzzRegionKeywords;
  if (!saved || typeof saved !== 'object') return ENTERTAINMENT_TERMS;
  return Object.fromEntries(Object.entries(ENTERTAINMENT_TERMS).map(([region, builtIn]) => {
    if (!Array.isArray(saved[region])) return [region, builtIn];
    const mine = saved[region].map(term => String(term || '').trim().toLowerCase()).filter(Boolean);
    // Two or more retired words means the list is the old saved default; a
    // single one was typed by the reader and is honoured.
    const ambiguous = RETIRED_ENTERTAINMENT_TERMS[region] || [];
    const retired = new Set(ambiguous.filter(term => mine.includes(term)).length > 1 ? ambiguous : []);
    const offered = new Set((legacyDefaults?.[region] || []).map(term => term.toLowerCase()));
    const kept = new Set(mine);
    return [region, [...new Set([
      // A term the settings page offered and the user deleted stays deleted.
      ...builtIn.filter(term => !(kept.size && offered.has(term) && !kept.has(term))),
      ...mine.filter(term => !retired.has(term)),
    ])]];
  }));
}

const isHollywoodTrade = story => {
  const host = hostOf(story);
  return HOLLYWOOD_TRADES.some(site => host === site || host.endsWith(`.${site}`));
};
const LANGUAGES = ['tamil', 'hindi', 'south', 'hollywood'];

export function classifyEntertainment(story, terms = ENTERTAINMENT_TERMS) {
  const filed = folderMatch(pathFolders(story), ENTERTAINMENT_PATHS);
  if (filed) return filed;
  const title = titleOf(story);
  const text = [summaryOf(story), story?.source].filter(Boolean).join(' ');
  if (hasHubTerm(title, terms.tv)) return 'tv';
  if (hasHubTerm(title, terms.ott)) return 'ott';
  const groups = LANGUAGES.map(id => [id, terms[id]]);
  const inTitle = countByGroup(title, groups);
  const inText = countByGroup(text, groups);
  const scores = LANGUAGES.map(id => [id,
    6 * Math.min(1, countHubTerms(title, ENTERTAINMENT_INDUSTRY_WORDS[id])) + 3 * inTitle[id]
    + 2 * Math.min(1, countHubTerms(text, ENTERTAINMENT_INDUSTRY_WORDS[id])) + inText[id]]);
  const best = scores.reduce((top, row) => (row[1] > top[1] ? row : top), ['', 0]);
  if (best[1]) return best[0];
  if (hasHubTerm(text, terms.tv)) return 'tv';
  if (hasHubTerm(text, terms.ott)) return 'ott';
  if (hasHubTerm(`${title} ${text}`, TV_PEOPLE)) return 'tv';
  return hasHubTerm(title, HINDI_TITLE_WORDS) ? 'hindi' : null;
}

export function classifySport(story) {
  const title = titleOf(story);
  const folder = folderMatch(pathFolders(story), SPORT_PATHS);
  // A single-sport feed is right about its sport: "Afghanistan Premier League"
  // from a cricket desk is not football.
  if (story?.hubGroup && hubCategory('sports').subs.some(sub => sub.id === story.hubGroup)) return folder && folder !== 'other' ? folder : story.hubGroup;
  const filed = folder;
  const ranked = Object.keys(SPORT_TERMS).map(id => [id, countHubTerms(title, SPORT_TERMS[id])]).filter(row => row[1]).sort((a, b) => b[1] - a[1]);
  if (filed) {
    // Correct a misfiled story only when the headline names another sport and
    // says nothing about the one it is filed under.
    if (ranked.length && !ranked.some(([id]) => id === filed)) return ranked[0][0];
    return filed;
  }
  if (ranked.length) return ranked[0][0];
  const summary = summaryOf(story);
  const fromSummary = Object.keys(SPORT_TERMS).map(id => [id, countHubTerms(summary, SPORT_TERMS[id])]).sort((a, b) => b[1] - a[1])[0];
  return fromSummary[1] ? fromSummary[0] : 'other';
}

export const isAiStory = story => hasHubTerm(titleOf(story), AI_TERMS)
  || hasHubTerm(summaryOf(story), ['artificial intelligence', 'machine learning', 'generative ai', 'large language model', 'large language models', 'chatgpt', 'openai']);

/** Only the headline counts: a police award can mention "technology" in passing. */
export const isTechHeadline = story => hasHubTerm(titleOf(story).replace(/\bblue[\s-]chips?\b/gi, ' '), TECH_HEADLINE_TERMS);

export function classifyBusiness(story) {
  const title = titleOf(story);
  if (hasHubTerm(title, BUSINESS_TERMS.crypto)) return 'crypto';
  const filed = folderMatch(pathFolders(story), BUSINESS_PATHS);
  if (filed) return filed;
  for (const id of ['markets', 'economy', 'companies']) if (hasHubTerm(title, BUSINESS_TERMS[id])) return id;
  // Business Line also files general news here; other desks are business-only.
  return isGeneralNewsFolder(story) ? null : 'companies';
}

/** A passing "posted on social media" in a summary is not a trend. */
export const hasTrendSignal = story => hasHubTerm(titleOf(story), TREND_TERMS)
  || hasHubTerm(`${titleOf(story)} ${summaryOf(story)}`, STRONG_TREND_TERMS);

export function classifySocialRegion(story, lane = '') {
  const text = `${titleOf(story)} ${summaryOf(story)}`;
  for (const id of ['tamilnadu', 'muscat', 'india']) if (hasHubTerm(text, SOCIAL_REGION_TERMS[id])) return id;
  return { chennai: 'tamilnadu', trichy: 'tamilnadu', local: 'muscat', india: 'india' }[lane] || 'world';
}

const place = (category, sub = null) => ({ category, sub });

function classifyTechnology(story, terms) {
  const target = folderMatch(pathFolders(story), TECH_PATHS);
  if (target?.[0] === 'entertainment') return place('entertainment', classifyEntertainment(story, terms) || 'other');
  if (target && !(target[0] === 'ai')) return place(...target);
  if (target || isAiStory(story)) return place('ai');
  if (hasHubTerm(titleOf(story), GAME_TERMS)) return place('gaming', 'games');
  if (hasHubTerm(titleOf(story), GADGET_TERMS)) return place('gaming', 'gadgets');
  if (hasHubTerm(titleOf(story), BUSINESS_TERMS.crypto)) return place('business', 'crypto');
  return place('technology');
}

/**
 * Give a story exactly one home. `lane` is the feed section it arrived in.
 * Returns null when the story does not belong in the Hub at all.
 */
export function classifyHubStory(story, lane, terms = ENTERTAINMENT_TERMS) {
  switch (lane) {
    case 'entertainment': {
      const named = classifyEntertainment(story, terms);
      if (!named && hasHubTerm(titleOf(story), GAME_TERMS)) return place('gaming', 'games');
      const sub = named || (isHollywoodTrade(story) ? 'hollywood' : null);
      // Dated, publisher-filed rows may sit in "More"; unverified ones may not.
      return sub ? place('entertainment', sub) : story?._buzzRetained ? place('entertainment', 'other') : null;
    }
    case 'tamil-news': return place('tamil-news', hubCategory('tamil-news').subs.some(row => row.id === story?.hubGroup) ? story.hubGroup : 'tamilnadu');
    case 'sports': return place('sports', classifySport(story));
    case 'technology': return classifyTechnology(story, terms);
    case 'business': {
      if (hasTechFolder(story)) return classifyTechnology(story, terms);
      const sub = classifyBusiness(story);
      return sub ? place('business', sub) : null;
    }
    case 'science': case 'health': case 'gaming': {
      const allowed = hubCategory(lane).subs.map(row => row.id);
      if (lane === 'science' && hasHubTerm(titleOf(story), SPACE_TERMS)) return place('science', 'space');
      return place(lane, allowed.includes(story?.hubGroup) ? story.hubGroup : allowed[0]);
    }
    case 'social': case 'world': case 'india': case 'chennai': case 'local': case 'trichy':
      return hasTrendSignal(story) ? place('social', classifySocialRegion(story, lane)) : null;
    default: return null;
  }
}

const hasTechFolder = story => pathFolders(story).some(folder => ['info-tech', 'technology', 'tech'].includes(folder));
