// Insight's way to the shared angles. It chooses and presents; it finds nothing by itself.
import { aspectLabel } from './aspects.js';
import { readAngles } from './index.js';
import consumers from './settings/consumers.json' with { type: 'json' };

export const INSIGHT_USES_SHARED_ANGLES = consumers.insight.on;

/** A view always shows. An aspect shows when a headline carries it or two publishers do. */
const strong = angle => angle.kind === 'view' || angle.publishers.length > 1 || angle.evidence.some(({ where }) => where === 'headline');

const shape = (rows, label, evidence, modality) => {
  const contributions = evidence.map(({ report, text }) => ({ row: rows[report], evidence: { label, scope: text, basis: 'shared-angle', modality, sourceContext: true }, scope: text, claims: [] }));
  return { ...contributions[0], contributions };
};

/** The event itself first, then its angles, in the form that Insight's ranked stories expect. */
export function insightAngles(rows = [], leadUrl = '') {
  const lead = Math.max(0, rows.findIndex(row => row.url === leadUrl));
  const reports = rows.map(row => ({ url: row.url, title: row.title || row.headline, summary: row.excerpt || row.summary || row.description, source: row.publisher || row.source, publishedAt: row.publishedAt }));
  const { base, event, angles } = readAngles(reports, { lead });
  if (!event) return [];
  return [
    shape(rows, base.length ? aspectLabel(base[0]) : 'Main report', [event], 'reported'),
    ...angles.filter(angle => consumers.insight.weakAspects || strong(angle)).slice(0, consumers.insight.most)
      .map(angle => shape(rows, angle.kind === 'view' ? `${angle.speaker}: ${angle.label.toLowerCase()}` : angle.label, angle.evidence, angle.kind === 'view' ? 'attributed' : 'reported')),
  ];
}
