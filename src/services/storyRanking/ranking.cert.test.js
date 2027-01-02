// The whole chain on real headlines: joining, the section adapters, repeats and the trace.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADAPTERS, checkPlace } from './adapters.js';
import { groupReadings } from './grouping.js';
import { rankMainStories, readStory } from './index.js';
import { removeRepeats } from './repeats.js';
import { describeTrace } from './trace.js';
import fixture from './fixtures/real_headlines.json';

const read = ({ feeds, ...row }) => readStory({ ...row, section: feeds[0] }, feeds);
const groups = groupReadings(fixture.rows.map(read));
const groupOf = title => groups.findIndex(group => group.members.some(member => member.story.title === title));
const where = title => read(fixture.rows.find(row => row.title === title)).where;

describe('joining reports of one event', () => {
  it.each([
    ['India and Chennai New Year', 'New Year celebrations LIVE: India rings in 2027', 'New Year 2027 celebrations: Traffic diversions, parking restrictions in Chennai'],
    ['Oman and Saudi: solidarity, trade', '‘We stand in full solidarity with Saudi Arabia,’ Oman FM Sayyid Badr says', 'Oman-Saudi Arabia trade exchange hits RO 2.47 billion'],
    ['strikes by Ukraine, strikes by Russia', 'Ukraine Strikes Russian Missile Plant Using Domestic Missiles, Says Zelensky', 'Russian attacks kill at least 13 across Ukraine'],
    ['strikes on Kyiv, strikes on a border region', 'Russia strikes Kyiv, damaging kindergarten ahead of New Year ceasefire', 'Russian governor says Ukrainian attacks killed five in border region'],
    ['one cameraman, 27 since 1996', 'Al Jazeera cameraman killed in drone strike on hotel in Sudan', 'Iraq to Sudan: 27 Al Jazeera journalists killed since 1996'],
    ['Cuba debate, Taiwan answer', 'Will the US strike on Cuba bolster China’s claim on Taiwan?', 'Taiwan rejects ‘erroneous remarks’ after Trump calls it part of China'],
    ['turnout of Oman, lead of Dhofar', 'Oman’s municipal elections draw record 53.09% turnout', 'Dhofar Governorate lead in municipal council election voter turnout'],
    ['mines in Meghalaya and Bengal', 'At Least 8 Killed After Explosion In Rat-Hole Coal Mine In Meghalaya', 'Bengal mine blast: Rescue operations enter 15th day, 20 still feared trapped'],
  ])('keeps apart: %s', (_, a, b) => {
    expect(groupOf(a)).toBeGreaterThan(-1);
    expect(groupOf(b)).toBeGreaterThan(-1);
    expect(groupOf(a)).not.toBe(groupOf(b));
  });
  it.each([
    ['the avalanche named by region and by valley', 'At least 60 dead after avalanche buries Kashmir village', 'At least 60 feared dead as massive avalanche buries village in Kashmir’s Gurez Valley'],
    ['the avalanche with another toll', "Over 65 Dead, Many Missing As Massive Avalanche Buries Village In J&K's Gurez", '31 bodies recovered, 25 missing after massive avalanche buries Gurez village'],
    ['the cameraman killed in Sudan', 'Al Jazeera cameraman killed in drone strike on hotel in Sudan', 'Drone attack on Sudan near Ethiopia border kills cameraman'],
    ['the solidarity statement', '‘We stand in full solidarity with Saudi Arabia,’ Oman FM Sayyid Badr says', "Sayyid Badr affirms Oman's full solidarity with Kingdom of Saudi Arabia"],
    ['the Meghalaya mine', 'At Least 8 Killed After Explosion In Rat-Hole Coal Mine In Meghalaya', 'Eight Assam workers killed in explosion at illegal Meghalaya coal mine'],
    ['the Taiwan answer', 'Taiwan rejects ‘erroneous remarks’ after Trump calls it part of China', 'Taiwan rejects reported Trump remarks on ‘inevitable’ Chinese invasion'],
  ])('joins: %s', (_, a, b) => {
    expect(groupOf(a)).toBeGreaterThan(-1);
    expect(groupOf(a)).toBe(groupOf(b));
  });
  // Headlines of tuning days, compared among the other headlines of their kind.
  const day = [
    ['Cyclone Arnab makes landfall in Andhra Pradesh', 'india'], ['Cyclone Arnab causes high waves in north Chennai, Tiruvallur', 'tn'],
    ["Turkiye's final draft at UN climate talks doesn't mention fossil fuels that cause global warming", 'world'], ["COP31: Backlash after Türkiye's draft agreement omits fossil fuels", 'world'],
    ['U.S. Vice-President Vance arrives in Switzerland to launch talks with Iran on its nuclear programme', 'world'], ['U.S. and Iran to talk in Switzerland as Tehran says it closed Strait of Hormuz again', 'world'],
    ['ICICI Bank Q1 Results: Profit jumps 16% YoY to Rs 14,805 crore; NII rises 13% as margins expand', 'india'], ['Yes Bank Q1 Results: Net profit surges 34% YoY to Rs 1,071 crore; NII advances 18%', 'india'],
    ['Sriperumbudur police arrest man for sexual assault on 15-year-old girl', 'tn'], ['Man arrested for sexually harassing woman in Vadapalani', 'tn'],
    ['Oman Air Cargo starts RFS between Muscat and Dubai', 'muscat'], ['Heavy rain expected in Kerala', 'india'], ['Teachers seek better pay in Bihar', 'india'], ['France counts its votes', 'world'],
  ].map(([title, feed], at) => readStory({ title, summary: '', url: `https://example.com/${at}`, source: `Paper ${at}`, publishedAt: Date.UTC(2026, 9, 28, 6), section: feed }, [feed]));
  const dayGroups = groupReadings(day);
  const together = (a, b) => dayGroups.some(group => [a, b].every(title => group.members.some(member => member.text.title.startsWith(title))));
  it.each([['a storm with a name', 'Cyclone Arnab makes', 'Cyclone Arnab causes'], ['one climate summit', "Turkiye's final draft", 'COP31: Backlash'], ['one round of talks', 'U.S. Vice-President Vance', 'U.S. and Iran to talk']])('joins: %s', (_, a, b) => { expect(together(a, b)).toBe(true); });
  it.each([['two bank results', 'ICICI Bank', 'Yes Bank'], ['two arrests in the same words', 'Sriperumbudur police', 'Man arrested for']])('keeps apart: %s', (_, a, b) => { expect(together(a, b)).toBe(false); });
  it('says which rule joined two reports', () => {
    const avalanche = groups[groupOf('At least 60 dead after avalanche buries Kashmir village')];
    expect(avalanche.links.length).toBe(avalanche.members.length - 1);
    for (const link of avalanche.links) expect(Boolean(link.rule && link.from && link.to)).toBe(true);
  });
});

describe('section adapters', () => {
  it('Top Stories has no place check, the other sections have their own', () => {
    expect(ADAPTERS.topStories.place).toBe(null);
    for (const id of ['world', 'india', 'chennai', 'trichy', 'muscat']) expect(Boolean(ADAPTERS[id].place), id).toBe(true);
  });
  it('Trichy is ready but stays off Main', () => {
    expect(ADAPTERS.trichy.onMain).toBe(false);
  });
  it('a story goes where it happened', () => {
    const fits = (id, title) => checkPlace(ADAPTERS[id], where(title)).ok;
    expect(fits('chennai', 'New Year 2027 celebrations: Traffic diversions, parking restrictions in Chennai')).toBe(true);
    expect(fits('muscat', 'New Year 2027 celebrations: Traffic diversions, parking restrictions in Chennai')).toBe(false);
    expect(fits('muscat', 'Oman goes to polls to elect Municipal Council members on Sunday')).toBe(true);
    expect(fits('india', 'At least 60 dead after avalanche buries Kashmir village')).toBe(true);
    expect(fits('world', 'At least 60 dead after avalanche buries Kashmir village')).toBe(false);
  });
});

describe('the ranked page', () => {
  const sections = {};
  for (const { feeds, ...row } of fixture.rows) for (const feed of feeds) (sections[feed] ??= []).push(row);
  const now = Math.max(...fixture.rows.map(row => Number(row.publishedAt))) + 600_000;
  const result = rankMainStories(sections, { now });
  const cards = Object.values(result.shown).flat();
  it('shows each event and each article once', () => {
    expect(cards.length).toBeGreaterThan(15);
    expect(new Set(cards.map(card => card.event)).size).toBe(cards.length);
    expect(new Set(cards.map(card => card.id)).size).toBe(cards.length);
  });
  it('puts the avalanche among the first three of Top Stories', () => {
    expect(result.shown.topStories.slice(0, 3).some(card => /avalanche/i.test(card.story.title))).toBe(true);
  });
  it('explains every card, and the points add up to its score', () => {
    for (const card of cards) {
      const points = card.trace.reduce((sum, step) => sum + (step.points || 0), 0);
      expect(Math.abs(points - card.score), card.story.title).toBeLessThanOrEqual(1);
      for (const line of describeTrace(card.trace)) expect(line).toMatch(/\[[a-z_]+\.json v\d+\]$/);
    }
  });
  it('gives the same page for the same stories in another order', () => {
    const turned = Object.fromEntries(Object.entries(sections).reverse().map(([id, rows]) => [id, [...rows].reverse()]));
    const again = rankMainStories(turned, { now });
    expect(Object.fromEntries(Object.entries(again.shown).map(([id, rows]) => [id, rows.map(card => card.id)]))).toEqual(Object.fromEntries(Object.entries(result.shown).map(([id, rows]) => [id, rows.map(card => card.id)])));
  });
  it('leaves an important event to Top Stories and a local one to its section', () => {
    const row = (event, level) => ({ id: event, event, level, score: level, trace: [] });
    const { shown } = removeRepeats({ topStories: { show: 2, rows: [row('big', 90), row('local', 50)] }, chennai: { show: 5, rows: [row('big', 90), row('local', 50)] } });
    expect(shown.topStories.map(card => card.event)).toEqual(['big']);
    expect(shown.chennai.map(card => card.event)).toEqual(['local']);
  });
  it('survives empty and broken input', () => {
    expect(Object.values(rankMainStories({}, { now }).shown).flat()).toHaveLength(0);
    expect(Object.values(rankMainStories({ india: [null, {}, { title: 'x' }], world: null }, { now }).shown).flat()).toHaveLength(0);
  });
});

describe('connected only behind its switch', () => {
  it('only newMainRanking uses the new ranking, and Main loads that on demand', () => {
    const files = [];
    const walk = dir => { for (const entry of readdirSync(dir, { withFileTypes: true })) { const path = join(dir, entry.name); if (entry.isDirectory()) { if (entry.name !== 'storyRanking' && entry.name !== 'node_modules') walk(path); } else if (/\.(jsx?|tsx?|mjs)$/.test(entry.name) && !entry.name.includes('.test.')) files.push(path); } };
    walk(join(process.cwd(), 'src'));
    expect(files.length).toBeGreaterThan(100);
    const using = pattern => files.filter(path => pattern.test(readFileSync(path, 'utf8'))).map(path => path.replaceAll('\\', '/').split('/src/')[1]).sort();
    expect(using(/(?:from|import)\s*\(?\s*['"][^'"]*storyRanking/)).toEqual(['services/newMainRanking/arrange.js']);
    expect(using(/from\s*['"][^'"]*newMainRanking/)).toEqual([]);
    expect(using(/import\(\s*['"][^'"]*newMainRanking/)).toEqual(['hooks/useNewMainRanking.js']);
  });
});
