// Insight and the critique: nothing changes while the switches are off; what each shows once it is on.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distinctRankedAngles } from '../insightRankedSelection.js';
import { buildStoryCritique } from '../storyCritique.js';
import { critiqueUsesSharedAngles } from './critique.js';
import { INSIGHT_USES_SHARED_ANGLES } from './insight.js';
import consumers from './settings/consumers.json';

const at = Date.UTC(2026, 5, 27, 9);
const row = (id, publisher, title, summary) => ({ id, url: `https://${id}.example/story`, title, summary, excerpt: summary, publisher, source: publisher, sourceGroup: id, publishedAt: at, occurrenceAnchorId: 'one' });
const rows = [
  row('bbc', 'BBC World', 'US strikes Iran after attack on cargo ship', 'Iran accuses the US of violating their deal and says it struck targets linked to American forces in response.'),
  row('hindu', 'The Hindu', 'Oil rises nearly 1% as U.S. launches new strikes against Iran', 'Supply tightens after the strikes on Iran and the attack on a cargo ship.'),
];
const story = { ...rows[1], newsEvidenceRows: rows };

describe('the switches', () => {
  it('are off, so both pages keep what they show today', () => {
    expect([consumers.insight.on, consumers.critique.on, INSIGHT_USES_SHARED_ANGLES, critiqueUsesSharedAngles('top-stories')]).toEqual([false, false, false, false]);
    expect(distinctRankedAngles(rows)).toEqual(distinctRankedAngles(rows, { shared: false }));
    expect(buildStoryCritique(story, { section: 'top-stories' })).toEqual(buildStoryCritique(story));
    expect(buildStoryCritique(story).views).toEqual([]);
  });
  it('cover the Top Stories section only: Breaking news and the newspaper name no section', () => {
    expect(consumers.critique.sections).toEqual(['top-stories']);
    for (const file of ['components/BreakingNews.jsx', 'features/home/StoryIntelligence.jsx']) expect(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')).not.toMatch(/<Story(?:Critique|EvidenceActions)[^>]*section=/);
  });
  it('sit at the only two places that read the shared angles', () => {
    const readers = readdirSync(new URL('../', import.meta.url)).filter(name => /\.js$/.test(name) && !/test/.test(name) && /from '\.\/storyAngles\//.test(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')));
    expect(readers.sort()).toEqual(['insightRankedSelection.js', 'storyCritique.js']);
  });
});

describe('Insight on the shared angles', () => {
  const found = distinctRankedAngles(rows, { shared: true, lead: rows[0].url });
  it('lists the event itself first, then each angle with the publisher\'s own words', () => {
    expect(found.map(({ evidence }) => evidence.label)).toEqual(['Security side', 'Iran: against', 'Economic side']);
    for (const { contributions } of found) for (const one of contributions) expect(`${one.row.title} ${one.row.excerpt}`).toContain(one.evidence.scope);
  });
  it('does not tell the event again as an angle', () => {
    const labels = list => distinctRankedAngles(list, { shared: true, lead: list[0].url }).slice(1).map(({ evidence }) => evidence.label);
    expect(labels([
      row('hindu', 'The Hindu', 'Spain train crash: Indian Embassy in Madrid issues helpline', 'The embassy opened a control room in Madrid.'),
      row('bbc', 'BBC World', 'Spain train crash: death toll stands at 68 near Madrid', 'The embassy of Spain gave the number.'),
    ])).not.toContain('Impact');
    expect(labels([
      row('hindu', 'The Hindu', 'U.S. to change visa rules for foreign students', 'The visa rules take effect in June.'),
      row('ndtv', 'NDTV', 'U.S. visa rules: what it means for foreign students and their families', 'The visa rules end open stays.'),
    ])).toContain('Impact');
  });
  it('gives a plain report one entry, which is below the two that Insight asks for', () => {
    expect(distinctRankedAngles([row('ndtv', 'NDTV', 'Three killed in a road accident in Pudukottai', '')], { shared: true })).toHaveLength(1);
  });
});

describe('the critique on the shared angles', () => {
  it('shows positions only, each with its speaker, words and link', () => {
    expect(buildStoryCritique(story, { shared: true }).views).toEqual([{
      speaker: 'Iran', type: 'Against', context: rows[1].title, excerpt: rows[0].summary, url: rows[0].url, title: rows[0].title, source: 'BBC World', key: 'iran against',
    }]);
  });
  it('leaves the sources panel as it is', () => {
    const { views, ...before } = buildStoryCritique(story);
    const { views: shared, ...after } = buildStoryCritique(story, { shared: true });
    expect(after).toEqual(before);
    expect(shared).not.toEqual(views);
  });
  it('leaves out what the card\'s own headline already says', () => {
    const iran = { ...story, title: 'Iran accuses the US of violating their deal after new strikes on Iran', url: 'https://ndtv.example/story' };
    expect(buildStoryCritique(iran, { shared: true }).views).toEqual([]);
  });
  it('takes no view from a report that only a name ties to the story', () => {
    const other = row('ndtv', 'NDTV', 'Iran rejects new oil inspections', 'Tehran speaks of pressure.');
    const joined = rule => buildStoryCritique({ ...rows[1], newsEvidenceRows: [rows[1], other], eventLinks: [{ from: rows[1].url, to: other.url, rule, detail: 'alike 0.20' }] }, { shared: true }).views.length;
    expect([joined('same wording'), joined('name in the news')]).toEqual([1, 0]);
  });
  it('reads no withdrawn report', () => {
    expect(buildStoryCritique({ ...story, newsEvidenceRows: [{ ...rows[0], status: 'withdrawn' }] }, { shared: true }).views).toEqual([]);
  });
});
