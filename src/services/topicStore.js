// The owner's topic list, and what was last found for each topic on it. Both
// are kept in a separate public repository: a scheduled job searches the list
// (scripts/search_topics.mjs) and this app reads the result. Nothing kept
// there may name this project.
import { SEARCH_COUNTRIES, SEARCH_LANGUAGES, leaveOut, searchPhrase } from '../utils/topicQueryBuilder.js';
import { inferTopicCountryEdition } from '../utils/topicCountryInference.js';
import { MAX_REPORTS_PER_TOPIC } from './followingArchive.js';
import { followingText } from './followingDesk.js';

export const TOPIC_STORE = 'reallakshman-web/common';
export const LIST_PATH = 'topics/list.txt';
export const RESULTS_PATH = 'topics/results.json';
export const LIST_PAGE = `https://github.com/${TOPIC_STORE}/edit/main/${LIST_PATH}`;
export const MAX_LISTED = 24;
const MAX_LINE = 600;

/** What a search asks for: `"Virat Kohli" OR Kohli -IPL` asks for either of two names. */
const phrasesOf = words => words.replace(/(^|\s)-(?:"[^"]*"|\S+)/g, ' ').replace(/[()]/g, ' ').split(/\sOR\s/i).map(followingText).filter(Boolean);

/** Reads one line of the list, such as `OpenAI OR ChatGPT -jobs [US]`. The mark is a region or a language, and is optional. */
export function readListLine(text) {
  const line = String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (line.length < 2 || line.length > MAX_LINE || line.startsWith('#')) return null;
  const mark = /\s\[([a-z]{2})\]$/i.exec(line);
  const words = mark ? line.slice(0, mark.index) : line;
  const phrases = phrasesOf(words);
  if (!phrases.length) return null;
  const lang = SEARCH_LANGUAGES.find(code => code === mark?.[1].toLowerCase()) || 'en';
  const country = SEARCH_COUNTRIES.find(code => code === mark?.[1].toUpperCase()) || inferTopicCountryEdition(words).country;
  return { line, words, phrases, lang, country: lang === 'en' ? country : 'IN' };
}

/** A followed topic as a line of the list, so the job searches it as the app would. */
export function topicLine(topic) {
  const { type, includeTerms, excludeTerms, lang = 'en', country } = topic.options || {};
  // A line that starts with # is a comment.
  const words = searchPhrase(String(topic.query || topic.name || '').replace(/\s+/g, ' ').replace(/^[#\s]+/, ''), { type, includeTerms });
  const full = [words, ...(excludeTerms || []).map(leaveOut)].join(' ');
  // The app applies left-out words itself, so a very long line can go without.
  const line = full.length > MAX_LINE - 5 ? words : full;
  const mark = lang !== 'en' ? lang : country && country !== inferTopicCountryEdition(line).country ? country : '';
  return mark ? `${line} [${mark}]` : line;
}

export function readList(text) {
  const seen = new Set();
  return String(text ?? '').split('\n').map(readListLine).filter(row => {
    const key = row?.line.toLowerCase();
    return key && !seen.has(key) && seen.add(key);
  }).slice(0, MAX_LISTED);
}

export const topicListText = topics => `${['# One topic per line.', ...new Set(topics.filter(topic => !topic.options?.paused).slice(0, MAX_LISTED).map(topicLine))].join('\n')}\n`;

/** Whether everything a listed search asks for belongs to this topic. */
export function searchFits(search, topic) {
  const own = readListLine(topicLine(topic));
  return Boolean(own) && own.lang === search.lang && own.country === search.country && search.phrases.every(phrase => own.phrases.includes(phrase));
}

export function readResults(value) {
  return (Array.isArray(value?.topics) ? value.topics : []).slice(0, MAX_LISTED).flatMap(row => {
    const search = readListLine(row?.search);
    // Only these four fields count, whatever else the file may hold.
    return search && row.checkedAt > 0 && Array.isArray(row.reports) ? [{ ...search, checkedAt: row.checkedAt, reports: row.reports.filter(Boolean).slice(0, MAX_REPORTS_PER_TOPIC).map(({ title, url, source, publishedAt }) => ({ title, url, source, publishedAt })) }] : [];
  });
}

/** The list and its results, or null while there is no list. Only two public files are read; nothing about the reader is sent. */
export async function loadTopicStore({ signal, fetcher = fetch } = {}) {
  const [list, results] = await Promise.all([LIST_PATH, RESULTS_PATH].map(path => fetcher(
    `https://raw.githubusercontent.com/${TOPIC_STORE}/main/${path}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })));
  if (list.status === 404) return null;
  if (!list.ok || !(results.ok || results.status === 404)) throw new Error('The topic list could not be read');
  const text = await list.text();
  const value = results.ok ? await results.json() : null;
  return { version: `${value?.updatedAt || 0} ${text}`, listed: readList(text), found: readResults(value) };
}
