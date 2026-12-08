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
    expect(buildStoryCritique(item).linkedSourceCount).toBe(2);
    expect(buildStoryCritique({ ...lead, sourceCount: 99 }).linkedSourceCount).toBe(1);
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
    expect(review.linkedSourceCount).toBe(1);
  });
  it('preserves explicit corrections and leaves headline-only reports without a fabricated excerpt', () => {
    const revision = { ...second, title: 'Correction: ' + lead.title, summary: '' };
    const [report] = buildStoryCritique({ ...lead, newsEvidenceRows: [revision] }).furtherReports;
    expect(report).toMatchObject({ type: 'Publisher correction', excerpt: '' });
  });
});

describe('Sources are not Other views', () => {
  const road = { ...lead, title: 'Waterfront road closure plan changes weekend traffic', summary: 'Muscat Municipality said road closure would ease traffic near the waterfront.' };
  const related = { ...road, url: 'https://bbc.com/road', source: 'BBC', sourceGroup: 'bbc' };
  const review = (summary, props = {}) => buildStoryCritique({ ...road, newsEvidenceRows: [{ ...related, summary, ...props }] });
  const opposition = 'Residents Association countered that road closure would push traffic into residential streets.';
  const combined = 'Muscat Municipality said road closure would ease traffic near the waterfront. However, ' + opposition;
  it('admits an attributed objection about the same claim from another outlet', () => {
    expect(review(opposition).views).toMatchObject([{speaker:'Residents Association', type:'Objection', url:related.url}]);
  });
  it('includes a distinct explanation rather than requiring outright opposition', () => {
    const story = { ...road, title:'Transit agency reports bus ridership growth', summary:'Transit Agency said ridership grew because of new routes, but Anita Rao argued ridership grew because the railway closed.' };
    expect(buildStoryCritique(story).views[0]).toMatchObject({speaker:'Anita Rao', type:'Alternative view'});
  });
  it('includes an objection present in the original article', () => {
    expect(buildStoryCritique({ ...road, summary: combined }).views).toMatchObject([{speaker:'Residents Association',url:road.url}]);
  });
  it('does not label an opinion without distinct attribution as another view', () => {
    expect(review('The roads are always busy.', {title:'Opinion: ' + road.title}).views).toEqual([]);
    expect(buildStoryCritique({ ...road, summary: 'Muscat Municipality said road closure would ease traffic, but Residents Association said road closure starts next Friday.' }).views).toEqual([]);
  });
  it('deduplicates the same quote from syndicated articles', () => {
    expect(buildStoryCritique({ ...road, summary:combined, wireService:'Reuters', newsEvidenceRows:[{...related,summary:combined,wireService:'Reuters'}] }).views).toHaveLength(1);
  });
  it('leaves publisher corrections in Sources even when they contain counter language', () => {
    const result = review(opposition, {title:'Correction: ' + road.title});
    expect(result.views).toEqual([]);
    expect(result.furtherReports[0].type).toBe('Publisher correction');
  });
  it('rejects unrelated and withdrawn articles, even if they carry explicit disagreement', () => {
    expect(review(opposition,{city:'Trichy',title:'Opposition responds to new budget in Trichy'}).views).toEqual([]);
    expect(review(opposition,{status:'withdrawn'}).views).toEqual([]);
  });
  it('keeps same wording, anonymous and headline-only reports out of views', () => {
    expect(review('Residents Association countered that road closure would ease traffic near the waterfront.').views).toEqual([]);
    expect(review('Critics countered that road closure would push traffic into residential streets.').views).toEqual([]);
    expect(buildStoryCritique({...road, summary:road.title}).views).toEqual([]);
  });
});
