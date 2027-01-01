// The critique's way to the shared angles: only who takes a position. It chooses and presents; it finds nothing by itself.
import { newsUrl } from '../newsStoryIdentity.js';
import { readAngles } from './index.js';
import consumers from './settings/consumers.json' with { type: 'json' };

const GONE = /^(withdrawn|retracted|removed)$/i;
const CORRECTION = /^(?:correction|clarification)\s*[:|–—-]/i;

/** Breaking news and the other places keep their own views: only the sections in the settings change. */
export const critiqueUsesSharedAngles = section => consumers.critique.on && consumers.critique.sections.includes(section);

/** Every report that the story carries, its own first. `eventReports` comes with the new ranking and says why each one is there. */
function reportsOf(story) {
  const more = story.eventReports?.reports || story.newsEvidenceRows || [];
  const seen = new Set([newsUrl(story)]);
  return [story, ...more.filter(row => { const url = newsUrl(row); if (!url || seen.has(url)) return false; seen.add(url); return true; })]
    .filter(row => !GONE.test(String(row.status || '')) && !CORRECTION.test(row.title || row.headline || ''));
}

/** The views of one story, in the form that the critique's panel shows. */
export function critiqueViews(story) {
  const reports = reportsOf(story);
  const { angles } = readAngles(reports, { links: story.eventReports?.links || null });
  return angles.filter(({ kind }) => kind === 'view').slice(0, consumers.critique.most).map(({ speaker, label, stance, evidence: [{ report, url, source, text }] }) => ({
    speaker, type: label, context: reports[0].title || reports[0].headline, excerpt: text, url, title: reports[report].title || reports[report].headline, source, key: `${speaker.toLowerCase()} ${stance}`,
  }));
}
