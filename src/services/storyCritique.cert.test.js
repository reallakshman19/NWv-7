import { describe, expect, it } from 'vitest';
import { buildStoryCritique } from './storyCritique.js';
import { evaluateBreakingRows } from './breakingNewsIntelligence.js';
const now = 1700000000000;
const lead = {
  title: 'Major earthquake strikes coastal region as buildings collapse', source: 'The Hindu',
  sourceGroup: 'the_hindu', url: 'https://thehindu.com/story', publishedAt: now - 20 * 60000,
  summary: 'The publisher reported damage to buildings and cited local officials.',
};
const second = {
  ...lead, source: 'BBC', sourceGroup: 'bbc', url: 'https://bbc.com/report',
  summary: 'Emergency services told the broadcaster that they were assessing damage.',
  publishedAt: now - 30 * 60000,
};
describe('story critique evidence', () => {
  it('preserves actual links through live Breaking instead of inferring evidence from the source count', () => {
    const [item] = evaluateBreakingRows([lead, second], now).items;
    expect(buildStoryCritique(item).furtherReports.map(report => report.url)).toEqual([second.url]);
    expect(buildStoryCritique({ ...lead, sourceCount: 99 }).furtherReports).toEqual([]);
  });
  it('rejects a different city, no original timestamp, and unusable links', () => {
    const story = { ...lead, city: 'Chennai', newsEvidenceRows: [
      { ...second, city: 'Muscat' }, { ...second, publishedAt: null },
      { ...second, url: 'javascript:void(0)' },
    ] };
    expect(buildStoryCritique(story).furtherReports).toEqual([]);
  });
  it('groups explicitly credited wire copies rather than counting them as other reports', () => {
    const wire = { ...lead, wireService: 'Reuters' };
    const copy = { ...second, wireService: 'Reuters' };
    const review = buildStoryCritique({ ...wire, newsEvidenceRows: [copy] });
    expect(review.original.wire).toBe('reuters');
    expect(review.furtherReports).toEqual([]);
    expect(review.repeated).toBe(1);
  });
  it('preserves explicit corrections and leaves headline-only reports without a fabricated excerpt', () => {
    const revision = { ...second, title: 'Correction: ' + lead.title, summary: '' };
    const [report] = buildStoryCritique({ ...lead, newsEvidenceRows: [revision] }).furtherReports;
    expect(report).toMatchObject({ type: 'Publisher correction', excerpt: '' });
  });
});
