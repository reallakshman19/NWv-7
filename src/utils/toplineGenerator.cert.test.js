import { describe, expect, it } from 'vitest';
import { generateTopline } from './toplineGenerator.js';

const now = Date.UTC(2026, 11, 24, 12);
const story = (title, source, hoursAgo = 1, more = {}) => ({ title, source, url: `https://${source}.example/${encodeURIComponent(title)}`, publishedAt: now - hoursAgo * 3_600_000, ...more });

describe('Main topline shows only trends', () => {
  it('does not substitute weather or historical content for no trend', () => {
    expect(generateTopline({
      onThisDay: [{ title: 'Historic copper discovery' }],
      weather: [{ title: 'Warm conditions continue' }],
    }, { now })).toBeNull();
  });

  it('names a topic of several publishers and keeps its reports', () => {
    const result = generateTopline({
      world: [
        story('Former PM Sheikh Hasina plans to return to Bangladesh', 'hindu', 2, { summary: 'She has lived in India since 2024.' }),
        story('Thousands wait in Dhaka as Sheikh Hasina announces her flight', 'bbc', 1, { imageUrl: 'https://bbc.example/a.jpg' }),
      ],
      india: [story('Delhi says Sheikh Hasina is free to go home to Dhaka', 'ndtv', 3)],
      technology: [story('A new phone for 2026', 'gadgets'), story('The best phone of 2026', 'verge')],
    }, { now });
    expect(result.type).toBe('TRENDING');
    expect(result.topics).toHaveLength(1);
    const [topic] = result.topics;
    expect(topic).toMatchObject({ label: 'Sheikh Hasina', publishers: 3, latestAt: now - 3_600_000, image: 'https://bbc.example/a.jpg' });
    expect(topic.reports.map(row => row.source).sort()).toEqual(['bbc', 'hindu', 'ndtv']);
  });

  it('makes no topic of years, months, everyday words, a country or one publisher', () => {
    expect(generateTopline({
      world: [
        story('Case against minister heard in India in December 2026', 'a'), story('India plans new year events for 2026', 'b'), story('Death toll rises in India in December', 'c'),
        story('Kolathur demolition starts early', 'same'), story('Kolathur demolition angers traders', 'same'),
      ],
    }, { now })).toBeNull();
  });

  it('cuts a summary at a word and drops the footer of a feed', () => {
    const { topics } = generateTopline({ world: [
      story('Light earthquake near Masirah felt by Karimov', 'a', 1, { summary: '<p>It was felt on the island.</p> The post Light earthquake near Masirah appeared first on A.' }),
      story('Karimov family safe after Masirah earthquake', 'b', 2), story('Mekedatu elephants treated', 'a', 3, { summary: `${'word '.repeat(80)}end` }), story('Villagers watch Mekedatu elephants', 'b', 4),
    ] }, { now });
    expect(topics[0].summary).toBe('It was felt on the island.');
    expect(topics[1].summary).toMatch(/word…$/); expect(topics[1].summary.length).toBeLessThan(302);
  });

  it('leaves out pages that come back every day', () => {
    expect(generateTopline({ world: [
      story('Gold Rate Today in Kolathur, 24 Dec 2026', 'a'), story('Kolathur Gold Rate Today: Check Latest Prices', 'b'), story('Zubair Horoscope Today for Kolathur readers', 'c'), story('Zubair Kolathur horoscope', 'd'),
    ] }, { now })).toBeNull();
  });

  it('leaves out old reports and one headline about many stories', () => {
    expect(generateTopline({ world: [
      story('Crowds greet Sheikh Hasina in Dhaka', 'a', 60), story('Dhaka prepares for Sheikh Hasina', 'b', 1), story('Morning digest: Sheikh Hasina lands in Dhaka; markets rise', 'c', 1),
    ] }, { now })).toBeNull();
  });

  it('puts the topic with more publishers first when both are as recent', () => {
    const { topics } = generateTopline({ world: [
      story('Vets treat Mekedatu elephants', 'a'), story('Villagers watch the Mekedatu elephants', 'b'),
      story('Fans mourn director Clint Eastwood in Carmel', 'a'), story('Actor Clint Eastwood has died, his Carmel office says', 'b'), story('Why Carmel loved Clint Eastwood', 'c'),
    ] }, { now });
    expect(topics.map(topic => topic.publishers)).toEqual([3, 2]);
    expect(topics[0].label).toBe('Clint Eastwood');
  });
});
