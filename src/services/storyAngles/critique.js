// The critique's way to the shared angles: only who takes a position. It chooses and presents; it finds nothing by itself.
import { newsUrl } from '../newsStoryIdentity.js';
import { readAngles } from './index.js';
import consumers from './settings/consumers.json' with { type: 'json' };

const GONE = /^(withdrawn|retracted|removed)$/i;
const CORRECTION = /^(?:correction|clarification)\s*[:|–—-]/i;

/** Breaking news and the other places keep their own views: only the sections in the settings change. */
export const critiqueUsesSharedAngles = section => consumers.critique.on && consumers.critique.sections.includes(section);

/** Every report that the story carries, its own first, and the joins between them as far as the new ranking says what they rest on. */
function reportsOf(story) {
  const at = new Map();
  const reports = [story, ...(story.newsEvidenceRows || [])].filter(row => {
    if (GONE.test(String(row.status || '')) || CORRECTION.test(row.title || row.headline || '')) return false;
    const url = newsUrl(row);
    if (row !== story && (!url || at.has(url))) return false;
    at.set(url, at.size);
    return true;
  });
  const links = story.eventLinks?.map(({ from, to, ...why }) => ({ ...why, from: at.get(newsUrl({ url: from })), to: at.get(newsUrl({ url: to })) })).filter(({ from, to }) => from !== undefined && to !== undefined);
  return { reports, links: links || null };
}

const wordsIn = text => new Set((String(text || '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []));
/** What a view adds to the card's own headline: its first words that the headline does not already say, or null. */
function newsOf({ evidence }, headline) {
  if (evidence.some(({ report, where }) => report === 0 && where === 'headline')) return null;
  const card = wordsIn(headline);
  return evidence.find(({ text }) => { const own = [...wordsIn(text)]; return own.filter(word => card.has(word)).length < own.length * consumers.critique.sameAsHeadline; }) || null;
}

/** The views of one story, in the form that the critique's panel shows. */
export function critiqueViews(story) {
  const { reports, links } = reportsOf(story);
  if (reports[0] !== story) return [];
  const headline = story.title || story.headline;
  return readAngles(reports, { links }).angles.filter(({ kind }) => kind === 'view').map(view => ({ ...view, news: newsOf(view, headline) })).filter(({ news }) => news).slice(0, consumers.critique.most).map(({ speaker, label, stance, news: { report, url, source, text } }) => ({
    speaker, type: label, context: headline, excerpt: text, url, title: reports[report].title || reports[report].headline, source, key: `${speaker.toLowerCase()} ${stance}`,
  }));
}
