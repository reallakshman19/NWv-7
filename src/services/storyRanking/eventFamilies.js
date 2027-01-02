// What kind of event a headline reports, and how many people it harmed.
import settings from './settings/event_families.json' with { type: 'json' };
import { firstWording, numberOf, NUMBER_SOURCE } from './text.js';
import { trace } from './trace.js';

const FILE = { file: 'event_families.json', version: settings.version };
const FAMILIES = [...settings.families, settings.harm];
const byId = new Map(FAMILIES.map(family => [family.id, family]));
const urls = new Map(settings.families.filter(family => family.url).map(family => [family.id, new RegExp(family.url, 'i')]));
const OTHER = { id: 'other', kind: 'other', join: 'none' };

export const familyById = id => byId.get(id) || OTHER;
export const FAMILY_IDS = [...FAMILIES.map(family => family.id), OTHER.id];
export const KINDS = [...new Set([...FAMILIES.map(family => family.kind), OTHER.kind])];

const fits = (family, text) => (firstWording(family.not, text) ? null : firstWording(family.words, text));

/** Deaths and injuries stated in a headline. Ages ("a 60-year-old"), sums of money and years are not counts. */
export function readToll(title) {
  const text = title.replace(/\b\d{1,3}[-\s](?:year|month|week|day)[-\s]olds?\b/gi, 'person').replace(/(?:₹|rs\.?|[$£€])\s*[\d.,]+(?:\s*(?:cr|crore|lakh|bn|billion|million|m|k)\b)?/gi, 'money').replace(/\baged \d+/gi, '');
  const count = (...patterns) => {
    for (const pattern of patterns) {
      const hit = new RegExp(pattern.replace(/#/g, `(${NUMBER_SOURCE})`), 'i').exec(text);
      const value = hit ? numberOf(hit[1]) : 0;
      if (value && !(value >= 1900 && value <= 2100)) return value;
    }
    return 0;
  };
  const dead = count("\\b#\\+?\\b(?! (?:crore|lakh|%|per cent|days?|hours?|years?|months?|km|kg))[^.,;:]{0,45}?\\b(?:killed|dead|die|dies|died|deaths|lose lives|lost lives|drown(?:ed)?|feared dead|martyred|electrocuted)\\b",
    '\\b(?:kills?|killing|killed|claims?|claimed|leaves?|dead|deaths?|toll)\\b[^.,;:]{0,26}?\\b#\\+?\\b(?! (?:crore|lakh|%|per cent|days?|hours?|years?|months?|km|kg|injured|hurt|others injured|houses|homes))');
  const hurt = count('\\b#\\+?\\b[^.;:]{0,24}?\\b(?:injured|hurt|wounded|hospitalised|hospitalized|fall ill|fell ill|taken ill|trapped|missing|rescued|stranded)\\b', '\\b(?:injures|injuring|hurts)\\b[^.,;:]{0,16}?\\b#\\b');
  const any = /\b(?:killed|kills?|dead|dies|died|death|deaths|fatal|fatally|murdered)\b/i.test(text);
  return { dead: dead || (any ? 1 : 0), stated: dead > 0, hurt };
}

/** The family of a story, with the wording that decided it. */
export function classifyEvent({ title, summary }, story = {}, { countries = 0 } = {}) {
  const path = String(story.url || '').replace(/^https?:\/\/[^/]+/, '');
  const made = (family, found, where) => ({ family, toll: readToll(title), weak: where === 'summary, weak', trace: [trace('event', FILE, family.id, found ? `"${found.text}" in the ${where}` : where)] });
  const opinion = byId.get('opinion');
  if (urls.get('opinion')?.test(path)) return made(opinion, null, 'publisher section');
  const harm = fits(settings.harm, title);
  const toll = readToll(title);
  for (const family of settings.families) {
    const found = fits(family, title);
    if (!found) continue;
    // "3 workers die at iPhone parts factory" is a harm before it is business news.
    if (harm && toll.stated && toll.dead >= settings.harmFirst.deaths && !settings.harmFirst.kinds.includes(family.kind)) return made(settings.harm, harm, 'headline');
    return made(family, found, 'headline');
  }
  if (harm) return made(settings.harm, harm, 'headline');
  for (const [id, pattern] of urls) if (pattern.test(path)) return made(byId.get(id), null, 'publisher section');
  // Only an event with its own name may be read from the summary: one passing word must not decide.
  const lead = summary.slice(0, settings.summaryLength || 160);
  for (const family of settings.families) if (family.summary) {
    const found = fits(family, lead);
    if (found) return made(family, found, 'summary');
  }
  // Nothing in the headline: let the first lines of the report name the kind, the widest families last.
  for (const family of settings.families) if (!settings.headlineOnly.includes(family.id)) {
    const found = fits(family, lead);
    if (found) return made(family, found, 'summary, weak');
  }
  if (countries > 1) return made(byId.get(settings.twoCountries.family), null, 'two countries named');
  return made(OTHER, null, 'no wording matched');
}

export const FAMILIES_SETTINGS = FILE;
