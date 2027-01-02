// What the shared module finds in real headlines: the event itself, other aspects, positions, copies and doubtful joins.
import { describe, expect, it } from 'vitest';
import { ASPECT_IDS, aspectsOf } from './aspects.js';
import { doubtfulReports, readAngles } from './index.js';
import { kindOf } from './kinds.js';
import { relatedViews } from './related.js';
import angles from './settings/angles.json';
import { describeTrace } from './trace.js';
import { viewsIn } from './views.js';

const report = (source, title, summary = '') => ({ source, title, summary, url: `https://${{ 'BBC World': 'bbc.com', NDTV: 'ndtv.com' }[source] || 'news.example'}/${title.length}-${summary.length}` });
const named = list => list.map(({ kind, aspect, speaker, stance }) => (kind === 'view' ? `${speaker}: ${stance}` : aspect));

const SHIP = [
  report('The Hindu', 'Three missing Indian seafarers onboard MT Settebello confirmed dead: Sonowal', 'Union Shipping Minister Sarbananda Sonowal said he has directed officials to ensure immediate repatriation of the rescued crew members'),
  report('Business Line', 'Three missing Indian seafarers onboard MT Settebello confirmed dead: Sonowal', "India on Wednesday summoned the US charge d'affaires to protest the US military attack on the commercial vessel off the Oman coast"),
  report('NDTV', 'Two Indian seafarers dead, one missing after U.S. attack on ship off Oman, says sailors’ union', "India condemns attack, summons U.S. Embassy’s Deputy Chief of Mission Jason Meeks to lodge a “strong protest”"),
];
const AVALANCHE = [
  report('The Hindu', 'At least 60 feared dead as massive avalanche buries village in Kashmir’s Gurez Valley', 'PM Modi announces ₹2 lakh ex-gratia for the next of kin'),
  report('BBC World', 'At least 60 dead after avalanche buries Kashmir village', 'The recovery of bodies "is proving difficult" because of extreme weather conditions, a minister has said.'),
  report('NDTV', 'Over 65 Dead, Many Missing As Massive Avalanche Buries Village In J&K\'s Gurez'),
];

describe('the event itself and its other aspects', () => {
  it('takes what most headlines say as the event, not as an angle', () => {
    const { base, event, angles: found } = readAngles(AVALANCHE);
    expect(base).toContain('impact');
    expect(event.text).toBe('At least 60 feared dead as massive avalanche buries village in Kashmir\'s Gurez Valley');
    expect(named(found)).toEqual(['official']);
    expect(found[0].evidence[0].text).toBe('PM Modi announces ₹2 lakh ex-gratia for the next of kin');
  });
  it('gives no angle to one plain report', () => {
    expect(readAngles([AVALANCHE[1]]).angles).toEqual([]);
    expect(readAngles([])).toMatchObject({ base: [], event: null, angles: [] });
  });
  it.each([
    ['Thai court sentences two men to death over Bangkok shrine bombing', 'legal'],
    ['December avalanches: why Gurez is so vulnerable', 'cause'],
    ['Oil rises nearly 1% as U.S. launches new strikes against Iran, supply tightens', 'economy'],
    ['Oman and Brunei elevate ties with strategic partnership agreement', 'diplomacy'],
    ['Families of trapped workers block road as protest grows', 'reaction'],
  ])('%s', (title, aspect) => expect(aspectsOf(title).map(hit => hit.aspect)).toContain(aspect));
  it.each([
    ['UN pauses Strait of Hormuz evacuation plan after cargo ship attacked', 'security'],
    ['Amid protest march in Delhi, Amit Shah meets Dharmendra Pradhan', 'reaction'],
    ['Israel launches fresh strikes on Lebanon despite Trump criticism', 'reaction'],
    ['Joshua Wong, face of Hong Kong\'s pro-democracy protests, jailed for 10 years', 'reaction'],
    ['Somali referee denied entry to the U.S. arrives home to hero\'s welcome', 'people'],
    ['The expert shares his forecast', 'economy'],
  ])('a word in passing is no aspect: %s', (title, aspect) => expect(aspectsOf(title, 'headline').map(hit => hit.aspect)).not.toContain(aspect));
  it('still reads a cause from the end of a headline', () => {
    expect(aspectsOf('India bans Telegram amid anger over exam paper leak concerns', 'headline').map(hit => hit.aspect)).toContain('cause');
  });
  it('does not read an impact into a denial, nor an attack into a disaster', () => {
    expect(aspectsOf('No injuries reported after tremor').map(hit => hit.aspect)).not.toContain('impact');
    expect(aspectsOf('Massive avalanche strikes Gurez area').map(hit => hit.aspect)).not.toContain('security');
  });
});

describe('who takes a position', () => {
  it.each([
    ["'Some of them I do not like', Trump on G20 leaders", 'Trump', 'against'],
    ['Sheikh Hasina to be \'arrested immediately\' if she returns: Bangladesh chief prosecutor', 'Bangladesh chief prosecutor', 'warns'],
    ['"I cannot work against conscience," Mr. Reddy said at a press conference', 'Mr. Reddy', 'against'],
    ['As Hasina reaches Kolkata, BNP activists chant slogans against her at border crossing', 'BNP activists', 'against'],
    ['Trump congratulates new Israeli PM Eisenkot, as Netanyahu vows to fight on', 'Netanyahu', 'warns'],
    ['West Asia war LIVE: Bahrain accuses Iran of launching a drone attack targeting the island kingdom', 'Bahrain', 'against'],
    ['Iran says the Strait of Hormuz is "fully closed," but the U.S. denies the claim', 'U.S.', 'denies'],
    ['Left leaders hail Lula\'s fourth win in Brazil', 'Left leaders', 'for'],
    ['CJP march: Protesters defy baton-charge, tear gas; say won\'t back off until demands met', 'Protesters', 'demands'],
    ['Minutes before the announcement, Iran\'s supreme leader warned of "unforgettable lessons" if the U.S. keeps attacking', 'Iran\'s supreme leader', 'warns'],
    ['Hezbollah rejects the ceasefire as Israeli strikes kill four in Lebanon; demands withdrawal from Lebanon', 'Hezbollah', 'against'],
    ['The U.S., Mr. Rubio said, would not "submit to the sterile vision of radical judges"', 'Mr. Rubio', 'against'],
    ['CPI State Secretary M Veerapandian on Friday said any act overstepping the law is unacceptable', 'CPI State Secretary M Veerapandian', 'against'],
    ['Yemen\'s Iran-backed Houthi rebels warned they were preparing to strike the Kingdom Tower', 'Yemen\'s Iran-backed Houthi rebels', 'warns'],
    ['DMK files complaint demanding action against those responsible', 'DMK', 'demands'],
  ])('%s', (text, speaker, stance) => {
    const found = viewsIn(text, new Set());
    expect(found.map(view => `${view.speaker}: ${view.stance}`)).toEqual([`${speaker}: ${stance}`]);
  });
  it.each([
    'Critics condemn the plan',
    'Experts warn of more rain',
    'He rejected the claim',
    'Supreme Court rejects Trump\'s request to stop California counting disputed votes',
    'Fresh blow to SpiceJet: SAT rejects plea against trading suspension',
    'DVAC questions former DMK minister KN Nehru at his Trichy residence',
    'China\'s yuan weakens as US chip curbs threaten renewed trade tensions',
    'Trump and Iran find a fragile peace as nuclear questions still loom',
    'Initially, it was said she planned to return home on December 16, the day of victory over Pakistan',
    'Google Warned Millions Before Quake Hit Venezuela',
    'Israel and Hamas urged to remove obstacles to aid as storms batter Gaza',
    'Omar Artan vows to officiate at the 2030 World Cup instead',
    'US Vice-President JD Vance and his wife welcomed their fourth child on Sunday',
    'Kiren Rijiju said the Rajya Sabha Secretariat has asked states to ratify the Bill',
    'Joshua Wong, face of Hong Kong\'s pro-democracy protests, jailed for 10 years',
    'Trump and Putin hold talks in Shenzhen',
  ])('nobody named, or no position: %s', text => expect(viewsIn(text, new Set(['critics', 'experts']))).toEqual([]));
  it('hears two speakers in one sentence', () => {
    const found = viewsIn('China said Trump\'s claims were fabricated and US Democrats said he was paving the way to undermine November\'s elections.', new Set());
    expect(found.map(view => `${view.speaker}: ${view.stance}`)).toEqual(['China: denies', 'US Democrats: against']);
  });
  it('takes a capital for its government', () => {
    const { angles: found } = readAngles([
      report('The Hindu', 'Iran says it had not reached a final decision on a deal with Washington'),
      report('NDTV', 'Tehran says nothing finalised on a deal with Washington, Iran war goes on'),
    ]);
    expect(named(found.filter(({ kind }) => kind === 'view'))).toEqual(['Iran: denies']);
  });
  it('joins the same speaker with the same position from several reports', () => {
    const { angles: found } = readAngles([
      report('NDTV', '"Blatant Violation Of Peace Deal": Iran Slams US After Strikes'),
      report('BBC World', 'US strikes Iran after attack on cargo ship', 'Iran accuses the US of violating their deal and says it struck targets linked to American forces in response.'),
    ]);
    const views = found.filter(({ kind }) => kind === 'view');
    expect(named(views)).toEqual(['Iran: against']);
    expect(views[0].publishers).toHaveLength(2);
  });
});

describe('copies and doubtful joins', () => {
  it('reads only the new words below a repeated headline', () => {
    const { angles: found, leftOut } = readAngles(SHIP);
    expect(leftOut).toEqual([]);
    for (const angle of ['official', 'diplomacy', 'India: against']) expect(named(found)).toContain(angle);
    expect(found.find(({ aspect }) => aspect === 'diplomacy').evidence[0].report).toBe(1);
  });
  it('counts a copied report once and gives it no angle', () => {
    const copy = { ...SHIP[2], source: 'DT Next', url: 'https://dtnext.example/copy' };
    const { angles: found, leftOut } = readAngles([...SHIP, copy]);
    expect(leftOut).toEqual([{ report: 3, reason: 'a copy', of: 2 }]);
    expect(found.find(({ speaker }) => speaker === 'India').evidence).toHaveLength(1);
  });
  it('shows nothing from a report of another story', () => {
    const other = report('Times of Oman', 'Bank raises deposit rates', 'The association condemned the move');
    const { angles: found, leftOut } = readAngles([...AVALANCHE, other]);
    expect(leftOut).toEqual([{ report: 3, reason: 'a doubtful join' }]);
    expect(named(found)).toEqual(['official']);
  });
  it('ends the speaker\'s name at a verb that is written with a capital', () => {
    const [view] = viewsIn('"Illegal War": Democrats Drop Impeachment Bomb As Trump Resumes Iran Strikes', new Set());
    expect([view?.speaker, view?.stance]).toEqual(['Democrats', 'against']);
  });
  it('keeps storms with different names apart', () => {
    const { leftOut } = readAngles([
      report('The Hindu', 'Cyclone Murasu nears Andhra coast, heavy rain floods Chennai', 'Cyclone Murasu is likely to cross the coast'),
      report('NDTV', 'Cyclone Akvan nears Andhra coast, heavy rain likely in Chennai', 'Cyclone Akvan is likely to cross the coast'),
    ]);
    expect(leftOut).toEqual([{ report: 1, reason: 'a doubtful join' }]);
  });
  it('reads from the grouping which joins rest on a name alone', () => {
    const links = [{ from: 0, to: 1, rule: 'same wording', detail: 'alike 0.60' }, { from: 1, to: 2, rule: 'name in the news', detail: 'binance, hack, alike 0.26' }];
    expect(doubtfulReports(links, 3, 0)).toEqual([2]);
  });
});

describe('views from related stories', () => {
  const at = Date.parse('2027-01-02T06:00:00Z');
  const item = (source, title, summary, hours = 1) => ({ ...report(source, title, summary), publishedAt: at - hours * 3_600_000 });
  const card = item('The Hindu', "Trump's renewed Iran attack sets up clash with Democratic Congress", 'The U.S. and Israeli strikes reignited a highly unpopular war');
  const edition = [
    card,
    item('NDTV', '"Illegal War": Democrats Drop Impeachment Bomb As Trump Resumes Iran Strikes', ''),
    item('BBC', 'China condemns U.S. strikes on Cuba', 'Beijing calls the attack illegal'),
    item('Mint', 'K.C. Venugopal slams Kerala government over ration delay', ''),
    item('ANI', 'Did Democrats oppose the Iran war before Trump resumed strikes?', ''),
    item('DT Next', 'Shallow fog in Delhi as minimum temperature falls', ''),
  ];
  it('takes a position on the same war, and none on another war, another matter or from a question', () => {
    const found = relatedViews(edition)(card);
    expect(found.map(({ speaker, type, source }) => [speaker, type, source])).toEqual([['Democrats', 'Against', 'NDTV']]);
    expect(['iran', 'war'].every(word => found[0].tie.shared.includes(word))).toBe(true);
  });
  it('leaves out the reports of the event itself and the speakers already shown', () => {
    const find = relatedViews(edition);
    expect(find(card, { without: [edition[1]] })).toEqual([]);
    expect(find(card, { known: [{ speaker: 'Democrats' }] })).toEqual([]);
  });
  it('does not take a first and a last name for two things in common', () => {
    const about = item('The Hindu', 'K.C. Venugopal urges KSU workers to raise grievances through party forums', '');
    expect(relatedViews([...edition, about])(about)).toEqual([]);
  });
  it('leaves out what is more than two days away', () => {
    expect(relatedViews([card, { ...edition[1], publishedAt: at - 60 * 3_600_000 }])(card)).toEqual([]);
  });
});

describe('settings and trace', () => {
  it('has one version, known aspects and no wording twice', () => {
    expect(Number.isInteger(angles.version)).toBe(true);
    expect(new Set(ASPECT_IDS).size).toBe(ASPECT_IDS.length);
    for (const id of [...Object.values(angles.frames), ...angles.neverBase, ...angles.headlineBase]) expect(ASPECT_IDS).toContain(id);
    for (const { id, words } of angles.aspects) expect(new Set(words).size, id).toBe(words.length);
  });
  it('says for every angle which words of which report it rests on', () => {
    const { angles: found, trace } = readAngles(SHIP);
    for (const angle of found) expect(describeTrace(angle.trace).join('\n')).toMatch(/".+" in the (?:headline|summary) of report \d/);
    expect(describeTrace(trace).join('\n')).toContain('base: impact');
  });
  it('keeps the kind of report beside its aspect', () => {
    expect([kindOf('Who was Lateef Bhat, LeT militant killed in Kulgam encounter?'), kindOf('Canada introduces Bill to restrict social media access'), kindOf('Bengal mine explosion LIVE updates: Death toll rises to 18')]).toEqual(['analysis', 'news', 'guide']);
  });
});
