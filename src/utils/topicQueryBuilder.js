/**
 * Builds a Google News RSS search URL from user keywords
 *
 * User types: "Tamil Nadu Elections"
 * Output: https://news.google.com/rss/search?q=Tamil+Nadu+Elections+when:7d&hl=en-IN&gl=IN&ceid=IN:en
 *
 * User types: "Sri Lanka floods"
 * Output: https://news.google.com/rss/search?q=Sri+Lanka+floods+when:7d&hl=en-LK&gl=LK&ceid=LK:en
 */
import { inferTopicCountryEdition } from './topicCountryInference.js';

export const SEARCH_COUNTRIES = ['IN', 'OM', 'LK', 'AE', 'US', 'GB', 'SG', 'AU'];
export const SEARCH_LANGUAGES = ['en', 'ta', 'hi'];
// Google News has no English edition for these and redirects to its US one.
const NO_EDITION = new Set(['OM', 'LK', 'AE']);
/** The country whose Google News edition answers a search. */
export const editionCountry = (country, lang) => (lang !== 'en' ? 'IN' : NO_EDITION.has(country) ? 'US' : country);

/** The words to search, with a topic's other names as alternatives. */
export function searchPhrase(topic, { type = '', includeTerms = [] } = {}) {
    // A name is one phrase: "Rohit Sharma", not any Rohit with any Sharma.
    const plain = !/["()]|\sOR\s/.test(topic);
    const main = ['person', 'team', 'company'].includes(type) && plain && /\s/.test(topic.trim()) ? `"${topic.trim()}"` : topic;
    const names = (Array.isArray(includeTerms) ? includeTerms : []).map(name => `"${String(name).replace(/"/g, '')}"`);
    return names.length ? `(${[plain || main !== topic ? main : `(${main})`, ...names].join(' OR ')})` : main;
}
export const leaveOut = term => `-${/\s/.test(term) ? `"${term}"` : term}`;

export function buildTopicQuery(topic, options = {}) {
    const inferred = inferTopicCountryEdition(topic);
    const {
        country = inferred.country,
        lang = inferred.lang,
        timeRange = '7d',  // 7 days by default
        excludeTerms = [],
        includeTerms = [],
        type = '',
    } = options;

    // Encode the base query
    // If the topic already contains URI encoded chars, we might double encode, but assume input is raw text.
    // However, if the user typed "A OR B", we want "A+OR+B". encodeURIComponent handles space as %20.
    // Google News accepts %20.

    let query = encodeURIComponent(searchPhrase(topic, { type, includeTerms }));

    // Add time constraint (e.g., when:7d for last 7 days)
    if (timeRange) {
        query += `+when:${timeRange}`;
    }

    // Add exclusion terms
    if (Array.isArray(excludeTerms)) {
        excludeTerms.forEach(term => {
            query += `+${encodeURIComponent(leaveOut(term))}`;
        });
    }

    // Construct Google News parameters
    // Regional languages take no country suffix: ta, not ta-IN.
    const hl = lang === 'en' ? `${lang}-${country}` : lang;
    const gl = country;                // Geolocation: IN or LK
    const ceid = `${country}:${lang}`; // Custom Edition ID: IN:en or LK:en

    return `https://news.google.com/rss/search?q=${query}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
}

