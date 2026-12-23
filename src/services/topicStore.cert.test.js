// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { inspectPublicText } from '../../scripts/public_release_identity.mjs';
import { buildTopicQuery } from '../utils/topicQueryBuilder.js';
import { FOLLOWING_STARTERS } from './followingDesk.js';
import { LIST_PAGE, LIST_PATH, MAX_LISTED, RESULTS_PATH, TOPIC_STORE, loadTopicStore, readList, readListLine, readResults, searchFits, topicLine, topicListText } from './topicStore.js';

const topic = (query, options = {}) => ({ id: query, name: query, query, options: { country: 'IN', lang: 'en', timeRange: '7d', ...options } });
const kohli = topic('Virat Kohli', { type: 'person', includeTerms: ['King Kohli'], excludeTerms: ['IPL', 'box office'] });

describe('the topic list', () => {
  it('writes a topic as the same search the app would run', () => {
    const line = topicLine(kohli);
    expect(line).toBe('("Virat Kohli" OR "King Kohli") -IPL -"box office"');
    const words = url => new URL(url).searchParams.get('q').replace(' when:7d', '');
    expect(words(buildTopicQuery(readListLine(line).words, { country: 'IN', lang: 'en' }))).toBe(words(buildTopicQuery('Virat Kohli', kohli.options)));
    expect(topicLine(topic('Budget', { country: 'GB' }))).toBe('Budget [GB]');
    expect(topicLine(topic('தேர்தல்', { lang: 'ta' }))).toBe('தேர்தல் [ta]');
    expect(topicLine(topic('Muscat', { country: 'OM' }))).toBe('Muscat');
    expect(topicLine(topic('#MeToo'))).toBe('MeToo');
  });
  it('reads back every topic it wrote, whatever its options', () => {
    const topics = [...FOLLOWING_STARTERS.map(row => ({ ...row, id: row.name })), kohli, topic('Budget', { country: 'GB' }), topic('தேர்தல்', { lang: 'ta' }), topic('#MeToo'),
      topic('A OR B', { includeTerms: ['Oman'] }), topic('x'.repeat(140), { excludeTerms: Array.from({ length: 8 }, (_, n) => `${'word '.repeat(12)}${n}`) })];
    const list = readList(topicListText(topics));
    expect(list).toHaveLength(topics.length);
    topics.forEach((row, index) => expect(list.filter(search => searchFits(search, row))).toEqual([list[index]]));
  });
  it('accepts a plainly typed line, and skips comments, blanks, repeats and paused topics', () => {
    expect(readList('# Mine\r\n\r\nCricket\r\n  cricket \nMuscat\n#Later\nx').map(row => row.line)).toEqual(['Cricket', 'Muscat']);
    expect(readListLine('Muscat')).toMatchObject({ country: 'OM', lang: 'en' });
    expect(readListLine('OpenAI OR ChatGPT -jobs [us]')).toMatchObject({ phrases: ['openai', 'chatgpt'], country: 'US' });
    expect(topicListText([topic('Chess', { paused: true }), topic('Cricket')])).toBe('# One topic per line.\nCricket\n');
    expect(readList(Array.from({ length: 40 }, (_, n) => `Topic ${n}`).join('\n'))).toHaveLength(MAX_LISTED);
  });
  it('uses a search only for a topic that covers everything it asks for', () => {
    const cricket = { ...FOLLOWING_STARTERS[2], id: 'c' };
    expect(searchFits(readListLine('Cricket'), cricket)).toBe(true);
    expect(searchFits(readListLine('Cricket -IPL'), cricket)).toBe(true);
    expect(searchFits(readListLine('Cricket OR Football'), cricket)).toBe(false);
    expect(searchFits(readListLine('Cricket Australia'), cricket)).toBe(false);
    expect(searchFits(readListLine('Budget'), topic('Budget', { country: 'GB' }))).toBe(false);
  });
});

describe('the stored results', () => {
  const report = { title: 'Port opens', url: 'https://news.google.com/rss/articles/a', source: 'Desk', publishedAt: 5, storyAliases: ['url:https://x.example/'] };
  it('keeps only well-formed searches and the four fields it needs', () => {
    const found = readResults({ topics: [{ search: 'Oman', checkedAt: 9, reports: [report, null] }, { search: 'Oman' }, { search: '#x', checkedAt: 9, reports: [] }, null] });
    expect(found).toHaveLength(1);
    expect(found[0].reports[0]).toEqual({ title: 'Port opens', url: report.url, source: 'Desk', publishedAt: 5 });
    expect([null, {}, { topics: 'x' }, []].map(readResults)).toEqual([[], [], [], []]);
  });
  const answer = files => vi.fn(async url => {
    const text = files[Object.keys(files).find(path => String(url).endsWith(path))];
    return typeof text === 'number' ? new Response('', { status: text }) : new Response(text);
  });
  it('reads two public files and sends nothing about the reader', async () => {
    const fetcher = answer({ [LIST_PATH]: 'Oman\nChess\n', [RESULTS_PATH]: JSON.stringify({ updatedAt: 7, topics: [{ search: 'Oman', checkedAt: 9, reports: [report] }] }) });
    const store = await loadTopicStore({ fetcher });
    expect(store.listed.map(row => row.line)).toEqual(['Oman', 'Chess']);
    expect(store.found).toMatchObject([{ line: 'Oman', checkedAt: 9 }]);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([LIST_PATH, RESULTS_PATH].map(path => `https://raw.githubusercontent.com/${TOPIC_STORE}/main/${path}`));
    for (const [, options] of fetcher.mock.calls) expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
  });
  it('is empty before setup, and fails rather than forget results during an outage', async () => {
    expect(await loadTopicStore({ fetcher: answer({ [LIST_PATH]: 404, [RESULTS_PATH]: 404 }) })).toBeNull();
    expect(await loadTopicStore({ fetcher: answer({ [LIST_PATH]: 'Oman', [RESULTS_PATH]: 404 }) })).toMatchObject({ found: [], listed: [{ line: 'Oman' }] });
    await expect(loadTopicStore({ fetcher: answer({ [LIST_PATH]: 'Oman', [RESULTS_PATH]: 503 }) })).rejects.toThrow();
    await expect(loadTopicStore({ fetcher: answer({ [LIST_PATH]: 429, [RESULTS_PATH]: 404 }) })).rejects.toThrow();
  });
  it('has an address the public release scan accepts', () => {
    expect(inspectPublicText(`${LIST_PAGE} ${TOPIC_STORE}`).identity).toBe(false);
  });
});
