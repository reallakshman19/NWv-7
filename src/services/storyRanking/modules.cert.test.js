// Real headlines, one block per module. Every misread here was on Main once.
import { describe, expect, it } from 'vitest';
import { readDate, dateStory } from './dates.js';
import { FAMILY_IDS, classifyEvent, familyById, readToll } from './eventFamilies.js';
import { rateImportance } from './importance.js';
import { readStory } from './index.js';
import { holds, kmBetween, locateStory, namedPlace, placesFit } from './places.js';
import { compileWording, firstWording, storyText } from './text.js';
import { describeTrace } from './trace.js';
import rows from './fixtures/real_headlines.json';
import adapters from './settings/adapters.json';
import dates from './settings/dates.json';
import families from './settings/event_families.json';
import grouping from './settings/grouping.json';
import importance from './settings/importance.json';
import places from './settings/places.json';
import cities from './settings/places_cities.json';
import repeats from './settings/repeats.json';

const TUESDAY = Date.UTC(2026, 11, 29, 6);
const family = (title, summary = '') => classifyEvent({ title, summary }).family.id;
const kind = title => familyById(family(title)).kind;
const read = title => { const { feeds, ...row } = rows.rows.find(item => item.title === title); return readStory({ ...row, section: feeds[0] }, feeds); };
const level = title => rateImportance(read(title)).level;

describe('settings files', () => {
  it('each has a version and says what it is for', () => {
    for (const [name, file] of Object.entries({ adapters, dates, families, grouping, importance, places, cities, repeats })) {
      expect(Number.isInteger(file.version) && file.version > 0, name).toBe(true);
      expect(Boolean(file.about || file.credit), name).toBe(true);
    }
  });
  it('every wording can be read', () => {
    const wordings = [];
    const collect = value => { if (Array.isArray(value)) value.forEach(item => (typeof item === 'string' ? wordings.push(item) : collect(item))); else if (value && typeof value === 'object') ['words', 'not', 'past', 'future'].forEach(name => value[name] && collect(value[name])); };
    [...families.families, ...importance.adjust, ...importance.reach, families.harm, dates].forEach(collect);
    expect(wordings.length).toBeGreaterThan(200);
    for (const wording of wordings) expect(compileWording(wording) instanceof RegExp, wording).toBe(true);
  });
  it('every kind of event has points, and points name only known kinds of event', () => {
    for (const id of FAMILY_IDS) expect(importance.base[id], id).toBeDefined();
    const used = [...Object.keys(importance.base), ...importance.scale.families, ...importance.adjust.flatMap(rule => rule.families || []), ...Object.values(adapters.sections).flatMap(section => Object.keys(section.raise || {}))];
    for (const id of used) expect(FAMILY_IDS.includes(id), id).toBe(true);
  });
  it('every place an adapter names is a known place', () => {
    for (const section of Object.values(adapters.sections)) for (const name of [...(section.place?.accept || []), ...(section.place?.reject || [])]) expect(Boolean(namedPlace(name)), name).toBe(true);
  });
});

describe('wordings', () => {
  it('reads any ending, a gap and a number', () => {
    expect(firstWording(['avalanche*'], 'Avalanches hit Kashmir')?.text).toBe('Avalanches');
    expect(firstWording(['(bus|truck) ... (crash*|overturn*)'], 'Bus carrying 40 pilgrims overturns near Salem')).toBeTruthy();
    expect(firstWording(['bat*ing'], 'Battery prices fall')).toBe(null);
  });
  it('drops the publisher that Google News adds', () => {
    expect(storyText({ title: 'Cargo Ship Attacked Near Oman - The Times of India', summary: 'Cargo Ship Attacked Near Oman&nbsp;&nbsp;The Times of India', url: 'https://news.google.com/rss/articles/x' }).title).toBe('Cargo Ship Attacked Near Oman');
  });
});

describe('kind of event', () => {
  it('a municipal election is an election, never general news', () => {
    for (const title of ['Oman goes to polls to elect Municipal Council members on Sunday', 'Results of fourth-term Municipal Councils elections announced', 'Voting Concludes Inside Oman in Fourth-term Municipal Councils Elections', 'Omani citizens to elect Municipal Councils members today']) expect(family(title), title).toBe('local_election');
  });
  it('the same accident in other words is the same kind', () => {
    for (const title of ['Bus accident near Salem leaves six dead', 'Road accident in Trichy: three killed', 'Six die in road mishap near Madurai', 'Three killed, 34 injured as two govt buses collide head-on near Sriperumbudur']) expect(family(title), title).toBe('road');
  });
  it('words with a second meaning do not decide', () => {
    expect(family('UP Woman Marries 3 Times, Dupes Husbands For Money And Government Schemes')).toBe('crime');
    expect(kind('In Visakhapatnam, unchecked effluents and plastic waste threatening the food chain')).not.toBe('economy');
    expect(kind("Stalin, Palaniswami slam Vijay government over ''victory festival'' amid drought")).toBe('politics');
  });
  it('counts people, not ages or years', () => {
    expect(readToll('At least 60 dead after avalanche buries Kashmir village')).toMatchObject({ dead: 60, stated: true });
    expect(readToll('60-year-old woman killed in Chennai')).toMatchObject({ dead: 1, stated: false });
    expect(readToll('Iraq to Sudan: 27 Al Jazeera journalists killed since 1996').dead).toBe(27);
  });
});

describe('places', () => {
  it('a valley lies in its region, and Kashmir towns fit each other through it', () => {
    const gurez = read('At least 60 feared dead as massive avalanche buries village in Kashmir’s Gurez Valley').where.place;
    const kashmir = read('At least 60 dead after avalanche buries Kashmir village').where.place;
    expect(placesFit(gurez, kashmir)).toBe(true);
    expect(holds(namedPlace('India'), gurez)).toBe(true);
  });
  it('two mines in two states are two places', () => {
    const [meghalaya, asansol] = [namedPlace('Meghalaya'), namedPlace('Asansol')];
    expect(placesFit(meghalaya, asansol)).toBe(false);
    expect(kmBetween(meghalaya, asansol)).toBeGreaterThan(350);
  });
  it('other names of one city are one place', () => {
    expect(namedPlace('Trichy')).toEqual(namedPlace('Tiruchirappalli'));
    expect(namedPlace('Bangalore')).toEqual(namedPlace('Bengaluru'));
  });
  it('"Centre" is the government of India, a media centre is not', () => {
    expect(locateStory({ title: 'T.N. seeks funds from the Centre', summary: '' }).pointers.map(place => place.name)).toContain('India');
    expect(locateStory({ title: 'Media Centre inaugurated', summary: '' }).pointers).toHaveLength(0);
  });
  it('takes the place from the opening of the report when the headline names none', () => {
    expect(locateStory({ title: 'Media Centre inaugurated', summary: 'Salalah: The Ministry of Information opened the centre' }).place.name).toBe('Salalah');
  });
});

describe('dates', () => {
  const day = (text, options) => readDate(text, TUESDAY, options)?.start ?? null;
  it('reads a weekday from the day of the report', () => {
    expect(day('Voters to cast their ballots this Tuesday')).toBe('2026-12-29');
    expect(day('Court to hear the plea on Friday')).toBe('2027-01-01');
    expect(day('The bus overturned on Sunday, police said. Six were killed')).toBe('2026-12-27');
  });
  it('reads 29-12-26 and 12/29/2026 as one day', () => {
    expect(day('Notice dated 29-12-26')).toBe('2026-12-29');
    expect(day('Filed on 12/29/2026')).toBe('2026-12-29');
    expect(day('Filed on 29/12/2026')).toBe('2026-12-29');
  });
  it('uses the habit of the publisher when both orders are possible', () => {
    expect(readDate('Due 05/01/2027', TUESDAY).start).toBe('2027-01-05');
    expect(readDate('Due 01/05/2027', TUESDAY, { monthFirst: true }).start).toBe('2027-01-05');
  });
  it('takes a bare month and day from the nearest year, and no day when none is stated', () => {
    expect(day('New rules from January 5')).toBe('2027-01-05');
    expect(day('Oman records sharp rise in satellite connectivity')).toBe(null);
  });
  it('uses the local day of the newsroom', () => {
    const late = Date.UTC(2026, 11, 29, 21);
    expect(dateStory({ title: 'Schools closed today', summary: '' }, { section: 'muscat', publishedAt: late, url: 'https://timesofoman.com/a' }).date.start).toBe('2026-12-30');
  });
});

describe('importance', () => {
  it('many deaths stand far above an actor\'s assault charge', () => {
    expect(level('At least 60 dead after avalanche buries Kashmir village')).toBeGreaterThan(level('Actor Kiefer Sutherland facing charges in alleged assault on Uber driver') + 30);
  });
  it('an essay full of heavy words stays low', () => {
    expect(level('Global Crossroads 2026: A World in Flux, an Order Under Strain')).toBeLessThan(15);
  });
  it('the vote stands above its press centre', () => {
    expect(level('Oman goes to polls to elect Municipal Council members on Sunday')).toBeGreaterThan(level('Media Centre for fourth-term Municipal Council Elections inaugurated'));
  });
  it('more dead is never less important', () => {
    const at = dead => rateImportance({ text: { title: 'x' }, event: { family: familyById('avalanche'), toll: { dead, stated: true, hurt: 0 } } }).level;
    for (const [less, more] of [[1, 3], [3, 8], [8, 20], [20, 60]]) expect(at(more)).toBeGreaterThanOrEqual(at(less));
  });
  it('every point has a rule, a file and a version', () => {
    const { level: total, trace } = rateImportance(read('At least 60 dead after avalanche buries Kashmir village'), { publishers: 4 });
    expect(Math.round(trace.reduce((sum, step) => sum + (step.points || 0), 0))).toBe(total);
    for (const line of describeTrace(trace)) expect(line).toMatch(/\[importance\.json v\d+\]$/);
  });
});
