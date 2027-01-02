// What Insight and the critique find in the same groups: today, and through their adapters on the shared angles.
import { newsIdentityKey } from '../../src/services/newsStoryIdentity.js';
import { buildStoryCritique } from '../../src/services/storyCritique.js';
import { ASPECT_IDS, aspectLabel } from '../../src/services/storyAngles/aspects.js';
import angles from '../../src/services/storyAngles/settings/angles.json' with { type: 'json' };
import { critiqueViews } from '../../src/services/storyAngles/critique.js';
import { insightAngles } from '../../src/services/storyAngles/insight.js';
import { findAttributedViews } from '../../src/services/storyViewEvidence.js';
import { distinctRankedAngles } from '../../src/services/insightRankedSelection.js';
import { sanitizeHtmlText } from '../../src/utils/htmlText.js';

// Insight's labels in the words of the new settings. Generous: every aspect that a label can stand for.
const LABELS = [
  [/human impact|consequence|disruption|interruption|damage|flooding|earthquake report|expected service/i, ['impact']], [/cause|explanation/i, ['cause', 'background']],
  [/policy|administration|decision|implementation|restriction|institutional response|authority|public service|mitigation|prevention|relief|rescue|operational/i, ['official']],
  [/court|legal|judicial|law enforcement|settlement|investigation|litigation|accountability|sentenc|jurisdiction/i, ['legal']], [/diplomatic|ceasefire|bilateral|negotiat|trade policy|visit/i, ['diplomacy']],
  [/market|econom|price|corporate|commercial|trade|financ|budget/i, ['economy']], [/leadership|coalition|parliament|cabinet|politic|election|legislat|campaign/i, ['politics']],
  [/security|military|strike|cyber/i, ['security']], [/protest|industrial action|demand|reaction|response/i, ['reaction']], [/outlook|prospect|warning|forecast|plans/i, ['outlook']],
  [/background|profile|explain|context|sequence|history|remembrance/i, ['background', 'people']], [/personal|account|testimony/i, ['people']],
];
// Labels that stand for somebody's position count as views.
const POSITION = /diplomatic response|dispute|political response|ceasefire position|criticism|allegation/i;
const aspectsOf = label => [...new Set(LABELS.filter(([words]) => words.test(label)).flatMap(([, aspects]) => aspects))];

const insightRow = (row, at) => { const text = sanitizeHtmlText(row.summary || '', { maxLength: 600 }); return { id: newsIdentityKey(row), at, url: row.url, title: row.title, excerpt: text, summary: text, publisher: row.source, source: row.source, publishedAt: Number(row.publishedAt) || Date.parse(row.publishedAt), occurrenceAnchorId: 'one' }; };

export function oldInsight(group) {
  return { angles: distinctRankedAngles(group.reports.map(insightRow)).map(({ row, evidence, contributions }) => {
    const reports = [...new Set([row, ...contributions.flatMap(one => [one.row, ...(one.observations || []).map(other => other.row)])].map(one => one.at))];
    const view = POSITION.test(evidence.label);
    return { either: true, kind: view ? 'view' : 'aspect', aspects: aspectsOf(evidence.label), speaker: '', stance: evidence.label, reports, text: `[${evidence.label}] ${evidence.scope}` };
  }) };
}

const views = (group, list) => ({ angles: list.map(view => ({ kind: 'view', aspects: ['reaction'], speaker: view.speaker, stance: view.key.split(' ').at(-1), reports: [group.reports.findIndex(row => row.url === view.url)], text: view.excerpt })) });
/** The critique as it is: it drops reports that its own check does not take for the same event. */
export const oldCritique = group => { const lead = group.reports[group.lead]; return views(group, buildStoryCritique({ ...lead, newsEvidenceRows: group.reports })?.views || []); };
/** Its view finder alone, given every report of the event. */
export function oldViews(group) {
  const lead = group.reports[group.lead];
  return views(group, group.reports.flatMap(row => findAttributedViews(row, { title: row.title, url: row.url, source: row.source }, lead.summary)));
}

const stanceOf = label => angles.stances.find(stance => label.endsWith(`: ${stance.label.toLowerCase()}`))?.id || '';
/** Through the adapters. Insight's first entry is the event itself and is no angle. */
export const newInsight = group => ({ angles: insightAngles(group.reports.map(insightRow), group.reports[group.lead].url).slice(1).map(({ evidence, contributions }) => {
  const aspect = ASPECT_IDS.find(id => aspectLabel(id) === evidence.label);
  return { kind: aspect ? 'aspect' : 'view', aspects: [aspect || 'reaction'], speaker: evidence.label.split(': ')[0], stance: stanceOf(evidence.label), reports: contributions.map(one => one.row.at), text: evidence.scope };
}) });
export const newCritique = group => views(group, critiqueViews({ ...group.reports[group.lead], newsEvidenceRows: group.reports, eventLinks: group.links?.map(({ from, to, ...why }) => ({ ...why, from: group.reports[from].url, to: group.reports[to].url })) }));
