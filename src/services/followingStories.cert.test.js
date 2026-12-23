import { describe, expect, it } from 'vitest';
import searches from './__fixtures__/followingTopicSearches.json';
import labels from './__fixtures__/followingStoryLabels.json';
import hard from './__fixtures__/followingHardTopics.json';
import { groupStoryReports, __storyGroupingInternalsForTest } from './storyGrouping.js';
import { arrangeStories, catchUp, groupTopicStories, headlineQuery, reportAngle, reportKey } from './followingStories.js';
import { ARCHIVE_BUDGET, FOLLOWING_ARCHIVE_KEY, MAX_REPORTS_PER_TOPIC, localReports, mergeArchive, readArchive, searchedReports, writeArchive } from './followingArchive.js';
import { forgetTopics, isQuiet, markStory, planStoryAlerts, readStoryBook, visitTopics, writeStoryBook } from './followingStoryBook.js';
import { SEARCH_EVERY, dueTopics, readSearchState, recordSearch } from './followingSchedule.js';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-22T10:00:00Z');
const report = (title, hours = 1, source = 'Desk', more = {}) => ({ title, source, url: `https://example.com/${reportKey(title + source)}`, publishedAt: NOW - hours * HOUR, ...more });
const topic = (id, query, options = {}) => ({ id, name: query, query, options: { timeRange: '7d', ...options } });
const memory = () => { const rows = new Map(); return { getItem: key => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, value) }; };

function pairScore(ids, topics = ids.map(id => ({ ...labels.topics[id], ...searches.topics[id] }))) {
  let right = 0, wrong = 0, missed = 0;
  for (const { stories, ambiguous, reports: rows, query } of topics) {
    const truth = new Map(stories.flatMap((members, index) => members.map(member => [member, index])));
    const found = new Map(groupStoryReports(rows, { ignoreWords: [query] }).flatMap((group, index) => group.map(row => [row.id, index])));
    const scored = rows.filter(row => !ambiguous.includes(row.id));
    scored.forEach((a, index) => scored.slice(index + 1).forEach(b => {
      const same = truth.has(a.id) && truth.get(a.id) === truth.get(b.id);
      const joined = found.get(a.id) === found.get(b.id);
      if (joined && same) right += 1; else if (joined) wrong += 1; else if (same) missed += 1;
    }));
  }
  return { precision: right / (right + wrong), recall: right / (right + missed) };
}

describe('story grouping on hand-labelled web searches', () => {
  it.each([['topics used for tuning', 'tune'], ['topics never used for tuning', 'test']])('%s: joins are right and most are found', (_, use) => {
    const score = pairScore(Object.keys(labels.topics).filter(id => labels.topics[id].use === use));
    expect(score.precision).toBeGreaterThanOrEqual(0.95);
    expect(score.recall).toBeGreaterThanOrEqual(0.7);
  });
  // Harder subjects, kept so a change cannot quietly undo what was gained. Floors are what the rules reach, not a target met.
  it.each([['isro', 0.95, 0.8], ['hyundai', 0.95, 0.9], ['real-madrid', 0.95, 0.4], ['chelsea', 0.95, 0.5], ['pakistan-cricket', 0.95, 0.7],
    ['karnataka', 0.9, 0.65], ['kerala', 0.9, 0.65], ['apple-iphone', 0.9, 0.5], ['mumbai', 0.9, 0.45], ['tata-motors', 0.95, 0.85], ['virat-kohli', 0.92, 0.7],
    ['samsung', 0.92, 0.5], ['liverpool', 0.95, 0.64], ['oneplus', 0.95, 0.95], ['xiaomi', 0.95, 0.8], ['realme', 0.9, 0.85], ['vivo', 0.95, 0.95],
    ['oppo', 0.95, 0.64], ['motorola', 0.95, 0.48], ['honor-phone', 0.95, 0.6], ['manchester-city', 0.95, 0.8],
    ['zomato', 0.95, 0.95], ['amazon', 0.95, 0.75], ['hyderabad', 0.95, 0.55], ['hardik-pandya', 0.95, 0.5], ['google-pixel', 0.95, 0.8], ['jio', 0.95, 0.8], ['infosys', 0.95, 0.88],
    ['kolkata', 0.75, 0.78], ['nvidia', 0.7, 0.35], ['mahindra', 0.95, 0.82], ['infinix', 0.95, 0.95], ['chennai', 0.95, 0.95], ['boeing', 0.72, 0.72]])('%s: holds its measured level', (id, right, found) => {
    const score = pairScore([], [hard.topics[id]]);
    expect(score.precision).toBeGreaterThanOrEqual(right);
    expect(score.recall).toBeGreaterThanOrEqual(found);
  });
  const together = (rows, query = 'Chelsea') => groupStoryReports(rows.map(([title, hours = 1], at) => report(title, hours, `Paper ${at}`)), { ignoreWords: [query] }).map(group => group.length).sort();
  it('reads one match however it is written, and keeps line-ups, results and other squads apart', () => {
    expect(together([['Arsenal v Chelsea preview and team news'], ['Predicted lineups: Chelsea vs. Arsenal']])).toEqual([2]);
    expect(together([['Arsenal 3-2 Chelsea: player ratings'], ['Highlights: Arsenal 3 Chelsea 2']])).toEqual([2]);
    expect(together([['Arsenal vs Chelsea: predicted lineups'], ['Arsenal 3-2 Chelsea: player ratings']])).toEqual([1, 1]);
    expect(together([['Confirmed Chelsea line up vs Arsenal'], ["Confirmed Chelsea Women's line up vs Arsenal"]])).toEqual([1, 1]);
    expect(together([['Arsenal vs Chelsea: predicted lineups'], ['Everton vs Chelsea: predicted lineups']])).toEqual([1, 1]);
  });
  it('keeps items cut from one headline template apart', () => {
    const apart = (query, ...titles) => expect(together(titles.map(title => [title]), query)).toEqual(titles.map(() => 1));
    apart('Kerala', 'Kerala Lottery results Samrudhi SM-86 weekly lottery winner list', 'Kerala Lottery results Karunya KR-780 weekly lottery winner list');
    apart('Apple', 'iOS 27.3 released: all the new features for users', 'iOS 27.4 released: all the new features for users');
    apart('Karnataka', 'Karnataka U19 W vs Chhattisgarh at Puducherry, One Day Trophy Elite, 10 Jan 2027', 'Chandigarh vs Karnataka U19 W at Puducherry, One Day Trophy Elite, 6 Jan 2027');
    // Two readings of one earthquake are not two items.
    expect(together([['Magnitude 3.9 earthquake jolts Dakshina Kannada, tremors felt'], ['Magnitude 4.0 earthquake jolts Dakshina Kannada, tremors felt']], 'Karnataka')).toEqual([2]);
  });
  it('keeps the news and the share-price move it caused apart, unless the move is a side note', () => {
    expect(together([['Adani in talks with IndiGo co-founder over airline venture'], ['IndiGo shares fall 4% on Adani airline venture talks with co-founder']], 'Adani')).toEqual([1, 1]);
    expect(together([['Tata Motors signs MoU for Sanand manufacturing plant'], ['Tata Motors signs MoU for Sanand manufacturing plant; shares down 2%']], 'Tata Motors')).toEqual([2]);
  });
  it('keeps what surrounds a match apart from its result', () => {
    const apart = (query, ...titles) => expect(together(titles.map(title => [title]), query)).toEqual(titles.map(() => 1));
    apart('Virat Kohli', "Kohli-Gambhir handshake after India's win in 3rd Sri Lanka ODI goes viral", 'Kohli century seals India win in 3rd Sri Lanka ODI');
    apart('Virat Kohli', 'Virat Kohli scores 88th international century', 'Virat Kohli must score 100 international centuries, says Akhtar', 'Virat Kohli second Indian past 17,000 international List A runs');
    apart('Liverpool FC', "Video: Liverpool's 10 best Premier League wins over Tottenham Hotspur", 'Liverpool 2-1 Tottenham Hotspur: Premier League highlights');
    apart('Liverpool FC', 'Team news: Confirmed Liverpool line-up v AFC Bournemouth', 'Team news: Confirmed Liverpool line-up for Players Cup tie at Burnley');
  });
  it('keeps product comparisons and bare name pages out of news stories', () => {
    expect(together([['OnePlus Turbo 7 Pro launched with cooling fan and 9,000mAh battery'], ['OnePlus Turbo 7 Pro vs iQOO Neo12: cooling fan and battery']], 'OnePlus')).toEqual([1, 1]);
    expect(together([['Erling Haaland'], ['Erling Haaland brace beats Hull'], ['Erling Haaland brace beats stubborn Hull']], 'Manchester City')).toEqual([1, 2]);
    // Runs scored against a team are not a comparison.
    expect(together([['Rohit Sharma opens up after 179 vs Sri Lanka in Bengaluru'], ['Rohit Sharma opens up on 179 against Sri Lanka in Bengaluru']], 'Rohit')).toEqual([2]);
  });
  const cardWith = (topicId, start) => {
    const { query, reports } = hard.topics[topicId];
    return groupStoryReports(reports, { ignoreWords: [query] }).find(group => group.some(row => row.title.startsWith(start))).map(row => row.title);
  };
  it('joins small stories that share words no other story uses', () => {
    const voters = cardWith('hyderabad', 'SIR final list: Hyderabad voters down');
    expect(voters).toHaveLength(2);
    expect(voters.some(title => title.startsWith('Nearly 20 lakh voters left out'))).toBe(true);
    expect(cardWith('google-pixel', 'What Will Google’s Pixel 11A Bring?').length).toBeGreaterThan(5);
    // Words like "Hyderabad", "arrested" or "killed" run through many stories, so they join nothing.
    expect(cardWith('hyderabad', 'Two pet dogs killed')).toHaveLength(1);
  });
  it('asks for stronger proof on a page of unrelated stories', () => {
    const page = [['Why people with diabetes need to think beyond blood sugar as they age'], ['5 bedtime habits that may help regulate blood sugar overnight, according to an endocrinologist'],
      ['Flu season arrives early across Europe'], ['New hospital opens in Muscat'], ['Study links walking to better sleep'], ['Vaccine drive reaches rural schools']];
    expect(groupStoryReports(page.map(([title], at) => report(title, 1, `Paper ${at}`)))).toHaveLength(page.length);
  });
  it('reads different everyday words for one event as the same', () => {
    expect(together([['Tata Motors hikes car prices from January'], ['Tata Motors vehicles costlier in price from January']], 'Tata Motors')).toEqual([2]);
    expect(together([['Vivo V80FE launches in India with ZEISS camera'], ['Vivo V80 FE launched in India: ZEISS camera and price']], 'Vivo')).toEqual([2]);
  });
  it('knows a followed club by its short name', () => {
    expect(together([['LFC 2-1 Tottenham: match highlights'], ['Liverpool 2-1 Tottenham: match highlights']], 'Liverpool FC')).toEqual([2]);
    expect(together([['City 2-1 Hull: match highlights'], ['Manchester City 2-1 Hull: match highlights']], 'Manchester City')).toEqual([2]);
    expect(together([['City 2-1 Hull: match highlights'], ['City 2-1 Everton: match highlights']], 'Manchester City')).toEqual([1, 1]);
  });
  it('counts "12th hundred" and "12 hundreds" as one milestone, but not 12 and 88', () => {
    const { conflicts, facts } = __storyGroupingInternalsForTest;
    const clash = (a, b) => conflicts(facts(a), facts(b));
    expect(clash('Shubman Gill reaches 12th ODI hundred', 'Shubman Gill fastest to 12 ODI hundreds')).toBe(false);
    expect(clash('Virat Kohli scores 88th international century', 'Virat Kohli has 12 centuries against one team')).toBe(true);
  });
  it('does not take a crash report for a phone rumour', () => {
    const { facts } = __storyGroupingInternalsForTest;
    expect(facts('Boeing 787 crash report may never be made public').preview).toBe('');
    expect(facts('Honor X90 may launch with a bigger battery').preview).toBe('tip');
  });
  it('keeps other kinds of report on one subject apart from its news', () => {
    const apart = (query, ...titles) => expect(together(titles.map(title => [title]), query)).toEqual(titles.map(() => 1));
    // A review, a teaser, a guide and a full player list.
    apart('Infinix', 'Infinix HOT 70 Pro 5G starts at Php 13,999', 'Infinix HOT 70 Pro 5G Review: Capable Phone with More Personality');
    apart('Mahindra', 'Mahindra Names Its Flagship Electric SUV Beacon, Unveil On January 11', 'New Mahindra Beacon Electric SUV Teased - Premium Flagship Over 4.7m, Launch 11 Jan 2027');
    apart('Mahindra', 'Mahindra Beacon is the name of the all-new flagship electric SUV', 'Mahindra Beacon: All You Need To Know About The Upcoming Electric SUV');
    apart('Kolkata', 'Ben Stokes named captain of Kolkata Knight Riders for 2027 IPL season', 'Kolkata Knight Riders IPL 2027: full players list with prices, Ben Stokes named captain');
    // "Here's all you need to know" at the end of launch news is still launch news.
    expect(together([['OnePlus Turbo 7 Pro launched in China: Here\'s all you need to know'], ['OnePlus Turbo 7 Pro launched in China with cooling fan']], 'OnePlus')).toEqual([2]);
  });
  it('keeps the steps around one event apart', () => {
    const apart = (query, ...titles) => expect(together(titles.map(title => [title]), query)).toEqual(titles.map(() => 1));
    apart('SpaceX', 'SpaceX scrubs Starship Flight 16 launch from Texas pad', 'SpaceX completes Starship Flight 16 launch from Texas pad');
    apart('Nvidia', 'US House passes bill to restrict AI chip exports to China', 'China vows measures against US laws to restrict AI chip exports');
    apart('Nvidia', 'US House passes AI chip export control bill', 'US Senate passes AI chip export control bill');
    apart('Kolkata', "Bomb threat ahead of Diljit Dosanjh's Salt Lake concert in Kolkata", "Late-night metro trains for Diljit Dosanjh's Salt Lake concert in Kolkata");
  });
  it('tells apart two companies doing the same thing, unless a headline names both', () => {
    expect(together([['Emirates drops Boeing 777-9 from 2027 schedule'], ['Lufthansa drops Boeing 777-9 from 2027 schedule']], 'Boeing')).toEqual([1, 1]);
    expect(together([['Emirates drops Boeing 777-9 from 2027 schedule'], ['Lufthansa drops Boeing 777-9 from 2027 schedule after Emirates']], 'Boeing')).toEqual([2]);
  });
  it('never joins price pages, used-car adverts or headlines cut from one template', () => {
    const apart = (query, ...titles) => expect(together(titles.map(title => [title]), query)).toEqual(titles.map(() => 1));
    apart('Royal Enfield', 'Royal Enfield Hunter 350 price in Tirunelveli - December 2026 on road price of Hunter 350', 'Royal Enfield Hunter 350 price in Mayurbhanj - December 2026 on road price of Hunter 350');
    apart('Toyota', 'Second Hand 2024 Toyota Urban Cruiser Hyryder V AT NeoDrive for sale at Rs. 14,95,000 in Mumbai.', 'Second Hand 2024 Toyota Urban Cruiser Hyryder V AT NeoDrive for sale at Rs. 15,56,740 in Delhi.');
    apart('Bayern Munich', 'Harry Kane’s Bayern Munich contract: Years, money, analysis', 'Jamal Musiala’s Bayern Munich contract: Years, money, analysis');
  });
  it('gathers one launch however each headline describes it', () => {
    expect(together([['OnePlus Turbo 7 Pro gaming phone debuts in China'], ['OnePlus launches Turbo 7 Pro with a cooling fan and 9,000mAh battery'], ['OnePlus Turbo 7 is official with a 185Hz display']], 'OnePlus')).toEqual([3]);
    const apart = (query, ...titles) => expect(together(titles.map(title => [title]), query)).toEqual(titles.map(() => 1));
    // What may come, another model, another country.
    apart('OnePlus', 'OnePlus Turbo 7 Pro launched in China with cooling fan', 'OnePlus Turbo 7 Pro may launch in India with cooling fan, tipster claims');
    apart('Xiaomi', 'Redmi Note 18 Pro Max launched with bigger battery and new chip', 'Xiaomi 18 Pro Max launched with bigger battery and new chip');
    apart('OnePlus', 'OnePlus Turbo 7 Pro launched in China with cooling fan', 'OnePlus Turbo 7 Pro launched in India with cooling fan');
    // A launch date is not a launch.
    apart('Vivo', 'Vivo V80 FE launched in India with 7,000mAh battery', 'Vivo V80 FE launch today: expected price, 7,000mAh battery');
  });
  it('tells apart what is reported about a product before it is out', () => {
    const rows = [['Oppo Reno 17 India price leaked ahead of January launch'], ['Oppo Reno 17 5G India price leaked online'],
      ['Oppo Reno 17 India launch date revealed'], ['Oppo Reno 17 to launch in India on January 7'],
      ['Oppo Reno 17 appears in new photos ahead of India launch'], ['Oppo Reno 17 survives drop test ahead of India launch']];
    expect(together(rows, 'Oppo')).toEqual([1, 1, 2, 2]);
    expect(together([['Honor Magic 9 Pro Max goes global with bigger battery'], ['Honor Magic 7 Pro Max tipped to go global with bigger battery']], 'Honor')).toEqual([1, 1]);
    // "Upcoming 17 Ultra" is not a model called "Upcoming".
    expect(together([['Realme unveils AceFPS gaming technology on its upcoming 17 Ultra'], ['Realme 17 Ultra teased with AceFPS gaming technology']], 'Realme')).toEqual([2]);
  });
  it('joins a comparison only with the same comparison', () => {
    expect(together([['Compare Galaxy S26 vs. Moto Signature 27'], ['Moto Signature 27 vs. Galaxy S26 Ultra']], 'Phones')).toEqual([1, 1]);
    expect(together([['Kia Carens Clavis vs Tata Punch - Price, Mileage & Features'], ['Tata Harrier vs Kia Carens Clavis - Price, Mileage & Features']], 'Kia')).toEqual([1, 1]);
    expect(together([['Compare OnePlus 13s vs. Xiaomi 13T'], ['Compare Xiaomi 13T vs. OnePlus 13s'], ['Compare OnePlus 13s vs. Vivo X500']], 'Phones')).toEqual([1, 2]);
  });
  it('splits a later event from an earlier one on the same subject', () => {
    const { reports, query } = hard.topics.isro;
    const groups = groupStoryReports(reports, { ignoreWords: [query] }).map(group => group.map(row => row.title).join(' | '));
    expect(groups.filter(titles => /parachute/i.test(titles) && /upright/i.test(titles))).toEqual([]);
    expect(groups.some(titles => titles.match(/parachute/gi)?.length > 15)).toBe(true);
  });
  it('never joins opposite outcomes, different scores or different matches', () => {
    const apart = (a, b) => expect(groupStoryReports([report(a, 1, 'A'), report(b, 2, 'B')])).toHaveLength(2);
    apart('Court approves Adani port merger plan in Gujarat', 'Court rejects Adani port merger plan in Gujarat');
    apart('Chennaiyin beat Goa 2-1 in Indian Super League', 'Chennaiyin beat Goa 3-0 in Indian Super League');
    apart('India beat Sri Lanka in 1st T20I at Rajkot stadium', 'India beat Sri Lanka in 2nd T20I at Rajkot stadium');
  });
  it('keeps two people appointed to the same kind of job apart, and one person\'s reports together', () => {
    const at = Date.UTC(2026, 11, 22);
    const row = (source, title, summary) => ({ source, title, summary, url: `https://${source}.example/${title.length}`, publishedAt: at });
    const stories = groupTopicStories([
      row('a', 'Nicholas Pooran named LSG captain for IPL 2027', 'Pooran takes over from Pant, who was traded to Delhi Capitals'),
      row('b', 'Pooran appointed LSG captain', 'Pooran joined LSG in 2023 and has been a batting mainstay'),
      row('b', 'Ben Stokes appointed Kolkata Knight Riders captain for IPL 2027', 'Stokes succeeds Ajinkya Rahane, who had retired from all forms of cricket'),
    ], { id: 'appointments', name: 'Cricket', query: 'cricket' });
    expect(stories.map(story => story.reports.map(report => report.title.includes('Pooran')))).toEqual(expect.arrayContaining([[true, true], [false]]));
    expect(stories).toHaveLength(2);
  });

  it('finds as many joined stories whatever order reports arrive in', () => {
    const rows = searches.topics.oman.reports;
    const shape = groups => groups.map(group => group.map(row => row.id).sort().join()).sort();
    expect(shape(groupStoryReports([...rows].reverse())).filter(ids => ids.includes(',')).length)
      .toBe(shape(groupStoryReports(rows)).filter(ids => ids.includes(',')).length);
  });
});

describe('topic > story > angle > report', () => {
  const cricket = topic('c', 'India Zimbabwe ODI squad');
  it('keeps every report and sets aside those that do not fit the topic', () => {
    const rows = searches.topics['india-zimbabwe-odi'].reports.map(row => ({ ...row, url: `https://example.com/${row.id}` }));
    const stories = groupTopicStories(rows, cricket);
    expect(stories.flatMap(story => story.reports)).toHaveLength(rows.length);
    const desk = arrangeStories(stories, { now: searches.capturedAt });
    expect(desk.all[0].publishers.length).toBeGreaterThan(10);
    expect(desk.loose.map(story => story.title).join()).toMatch(/Gautam Gambhir getting sacked/);
    expect(desk.all.map(story => story.title).join()).toMatch(/IND vs ZIM/);
    expect(groupTopicStories(rows, cricket)).toBe(stories);
  });
  it('shows an amended official notice as its own unread item, though it shares an address with the original', () => {
    const url = 'https://example.com/closure';
    const muscat = topic('m', 'Muscat');
    const saved = mergeArchive({}, [muscat], { m: [report('Muscat road closure from Qurum', 3, 'Times', { url }),
      report('Muscat road closure cancelled from Qurum', 1, 'Times', { url, civicRevision: 'civic-a:20261222090000', followingFeed: 'civic' })] }, NOW);
    const stories = groupTopicStories(saved.m.rows, muscat);
    expect(stories.map(story => story.title).sort()).toEqual(['Muscat road closure cancelled from Qurum', 'Muscat road closure from Qurum']);
    const [original] = stories.filter(story => !story.lead.civicRevision);
    const desk = arrangeStories(stories, { book: markStory({}, 'm', original, { openedAt: NOW }, NOW).m, now: NOW });
    expect(desk.all.filter(story => !story.read).map(story => story.title)).toEqual(['Muscat road closure cancelled from Qurum']);
  });
  it('labels angles only on clear wording', () => {
    expect(reportAngle('BCCI announces squad for Zimbabwe tour')).toBe('official');
    expect(reportAngle('Gavaskar slams selectors over Rohit')).toBe('reaction');
    expect(reportAngle('Pant slams 79-ball ton')).toBe('news');
    expect(reportAngle('When will the squad be announced?')).toBe('analysis');
    expect(reportAngle('IND vs SL live streaming details')).toBe('guide');
    expect(reportAngle('Fire at Sohar warehouse')).toBe('news');
  });
  it('sorts by what is new since the last visit, then remembers opening, pinning and muting', () => {
    const rows = [report('Adnoc tanker struck near Sohar port', 2, 'A', { seenAt: NOW }), report('Tanker struck near Sohar port, Adnoc says', 30, 'B', { seenAt: NOW - 30 * HOUR }),
      report('Oman hotel revenues rise', 3, 'C', { seenAt: NOW }), report('Oman wild olives genetic study', 60, 'D', { seenAt: NOW - 60 * HOUR })];
    const oman = topic('o', 'Oman OR Sohar');
    const stories = groupTopicStories(rows, oman);
    let book = { o: { since: NOW - 10 * HOUR, at: NOW, marks: [] } };
    const desk = () => arrangeStories(stories, { book: book.o, now: NOW });
    expect([desk().new.length, desk().developing.length, desk().earlier.length]).toEqual([1, 1, 1]);
    expect(desk().developing[0].newReports).toHaveLength(1);
    expect(desk().unread).toBe(2);
    book = markStory(book, 'o', desk().developing[0], { openedAt: NOW }, NOW);
    expect(desk().unread).toBe(1);
    book = markStory(book, 'o', desk().new[0], { muted: true }, NOW);
    expect(desk().muted).toHaveLength(1);
    expect(desk().unread).toBe(0);
    book = markStory(book, 'o', desk().earlier[0], { pinned: true }, NOW);
    expect(desk().all[0].pinned).toBe(true);
    // The story grows: its mark follows it, and the new report shows as new.
    const grown = arrangeStories(groupTopicStories([...rows, report('Adnoc tanker near Sohar port struck again', -0, 'E', { publishedAt: NOW + HOUR, seenAt: NOW + HOUR })], oman), { book: book.o, now: NOW + HOUR });
    expect(grown.developing[0]).toMatchObject({ read: false, openedAt: NOW });
    expect(grown.developing[0].newReports).toHaveLength(1);
  });
  it('catches up with the most reported stories and never repeats one across topics', () => {
    const rows = [report('Tanker struck near Sohar port', 2, 'A'), report('Tanker struck near Sohar port, navy says', 3, 'B'), report('Sohar school fair opens', 1, 'C')];
    const topics = [topic('a', 'Sohar'), topic('b', 'tanker')];
    const desks = Object.fromEntries(topics.map(row => [row.id, arrangeStories(groupTopicStories(rows.slice(), row), { now: NOW })]));
    const groups = catchUp(topics, desks, { now: NOW });
    expect(groups[0].stories[0].publishers).toHaveLength(2);
    expect(groups.flatMap(row => row.stories).map(story => story.id)).toHaveLength(new Set(groups.flatMap(row => row.stories).map(story => story.id)).size);
  });
  it('shortens a headline into a search, in any script', () => {
    expect(headlineQuery('Ben Stokes appointed Kolkata Knight Riders captain for IPL 2027')).toBe('Stokes Kolkata Knight Riders');
    expect(headlineQuery('தமிழ்நாடு தேர்தல் தேதி அறிவிப்பு')).toMatch(/^தமிழ்நாடு தேர்தல்/);
  });
});

describe('reports kept on the device', () => {
  const oman = topic('o', 'Oman');
  it('merges copies, drops old and left-out reports, and reports no change when nothing is new', () => {
    const items = [report('Oman opens port', 1), report('Oman opens port', 2, 'Desk', { url: 'https://other.example/x', imageUrl: 'https://img.example/a.jpg' }),
      report('Oman history', 24 * 9), report('Oman cricket', 3), { title: 'Oman undated', url: 'https://example.com/u' }];
    const first = mergeArchive({}, [oman], { o: searchedReports(items, NOW) }, NOW);
    expect(first.o.rows.map(row => row.title)).toEqual(['Oman opens port', 'Oman cricket']);
    expect(first.o.rows[0].image).toBe('https://img.example/a.jpg');
    expect(mergeArchive(first, [oman], { o: searchedReports(items, NOW + HOUR) }, NOW)).toBe(first);
    const edited = { ...oman, options: { ...oman.options, excludeTerms: ['cricket'] } };
    expect(mergeArchive(first, [edited], {}, NOW).o.rows).toHaveLength(1);
    expect(mergeArchive(first, [{ ...oman, query: 'Muscat' }], {}, NOW)).toEqual({});
    expect(mergeArchive(first, [], {}, NOW)).toEqual({});
  });
  it('keeps the week when one day alone could fill every place', () => {
    const at = (count, from, step) => Array.from({ length: count }, (_, n) => report(`Oman item ${from}h ${n}`, from + n * step, `Source ${n}`));
    const rows = searchedReports([...at(150, 0, 0.1), ...at(40, 30, 0.1), ...at(30, 75, 0.1), ...at(3, 130, 1)], NOW);
    const first = mergeArchive({}, [oman], { o: rows }, NOW);
    const between = (from, to) => first.o.rows.filter(row => NOW - row.publishedAt >= from * HOUR && NOW - row.publishedAt < to * HOUR).length;
    expect(first.o.rows).toHaveLength(MAX_REPORTS_PER_TOPIC);
    expect([between(0, 24), between(24, 72), between(72, 120), between(120, 168)]).toEqual([60, 29, 28, 3]);
    expect(first.o.rows[0].title).toBe('Oman item 0h 0');
    expect(mergeArchive(first, [oman], { o: rows }, NOW)).toBe(first);
    // Places nobody older needs still go to today.
    expect(mergeArchive({}, [oman], { o: searchedReports(at(150, 0, 0.1), NOW) }, NOW).o.rows).toHaveLength(MAX_REPORTS_PER_TOPIC);
  });
  it('matches news already loaded without a search', () => {
    expect(localReports([oman], { world: [report('Oman opens port'), report('Iran talks')] }).o.map(row => row.title)).toEqual(['Oman opens port']);
  });
  it('survives a reload and stays within its storage budget', () => {
    const topics = Array.from({ length: 24 }, (_, n) => topic(`t${n}`, `Oman ${n}`));
    const rows = Array.from({ length: 200 }, (_, n) => report(`Oman story number ${n} ${'long headline '.repeat(12)}`, n / 10, `Source ${n}`, { summary: `A different summary ${n} ${'text '.repeat(60)}` }));
    const archive = mergeArchive({}, topics, Object.fromEntries(topics.map(row => [row.id, searchedReports(rows, NOW)])), NOW);
    expect(archive.t0.rows).toHaveLength(MAX_REPORTS_PER_TOPIC);
    const store = memory();
    expect(writeArchive(store, archive)).toBeLessThan(MAX_REPORTS_PER_TOPIC);
    expect(store.getItem(FOLLOWING_ARCHIVE_KEY).length).toBeLessThanOrEqual(ARCHIVE_BUDGET);
    const restored = readArchive(store, topics, NOW);
    expect(restored.t23.rows[0].title).toBe(archive.t23.rows[0].title);
    store.setItem(FOLLOWING_ARCHIVE_KEY, '{broken');
    expect(readArchive(store, topics, NOW)).toEqual({});
  });
});

describe('alerts, one per story', () => {
  const plan = (rows, options, book = {}, since = NOW - 5 * HOUR) => {
    const row = topic('o', 'Oman', options);
    return planStoryAlerts([row], { o: groupTopicStories(rows, row) }, book, { o: since }, NOW);
  };
  const tanker = count => Array.from({ length: count }, (_, n) => report(`Oman tanker struck near Sohar port ${'abcdefgh'[n]}`, 1 + n / 10, `Source ${n}`));
  it('rings once for a story, however many publishers repeat it at first', () => {
    const first = plan(tanker(2), { alerts: 'all' });
    expect(first.alerts).toHaveLength(1);
    expect(plan(tanker(3), { alerts: 'all' }, first.book).alerts).toHaveLength(0);
    const developed = plan(tanker(5), { alerts: 'all' }, first.book);
    expect(developed.alerts).toMatchObject([{ developing: true }]);
  });
  it('waits for three publishers on "major", and stays silent when off, paused, muted or already old', () => {
    expect(plan(tanker(2), { alerts: 'major' }).alerts).toHaveLength(0);
    expect(plan(tanker(3), { alerts: 'major' }).alerts).toHaveLength(1);
    expect(plan(tanker(5), { alerts: 'off' }).alerts).toHaveLength(0);
    expect(plan(tanker(5), { alerts: 'all', paused: true }).alerts).toHaveLength(0);
    expect(plan(tanker(5), { alerts: 'all' }, {}, NOW).alerts).toHaveLength(0);
    const [story] = groupTopicStories(tanker(5), topic('o', 'Oman'));
    expect(plan(tanker(5), { alerts: 'all' }, markStory({}, 'o', story, { muted: true }, NOW)).alerts).toHaveLength(0);
    expect(plan(tanker(2), { alerts: 'off' }, markStory({}, 'o', story, { pinned: true }, NOW)).alerts).toHaveLength(1);
  });
  it('knows quiet hours across midnight', () => {
    const at = (hours, minutes = 0) => new Date(2026, 11, 22, hours, minutes);
    const quiet = { on: true, from: '22:00', to: '07:00' };
    expect([at(23), at(6, 59), at(7), at(12)].map(time => isQuiet(quiet, time))).toEqual([true, true, false, false]);
    expect(isQuiet({ ...quiet, on: false }, at(23))).toBe(false);
  });
  it('treats a quick return as the same visit and forgets unfollowed topics', () => {
    let book = visitTopics({}, ['a'], NOW);
    book = visitTopics(book, ['a'], NOW + 5 * 60_000);
    expect(book.a).toMatchObject({ since: 0, at: NOW });
    book = visitTopics(book, ['a'], NOW + 2 * HOUR);
    expect(book.a).toMatchObject({ since: NOW, at: NOW + 2 * HOUR });
    const store = memory();
    writeStoryBook(store, book);
    expect(readStoryBook(store)).toEqual(book);
    expect(forgetTopics(book, [])).toEqual({});
  });
});

describe('automatic search timing', () => {
  const topics = [topic('a', 'A1'), topic('b', 'B1'), topic('c', 'C1'), topic('d', 'D1', { paused: true })];
  const agreed = { informed: true, manual: false, topics: {} };
  const ids = rows => rows.map(row => row.id);
  it('sends nothing until the reader has agreed, or when set to manual', () => {
    expect(dueTopics(readSearchState(memory()), topics, NOW)).toEqual([]);
    expect(dueTopics({ ...agreed, manual: true }, topics, NOW)).toEqual([]);
  });
  it('runs two at a time, skips paused topics, and waits between searches', () => {
    expect(ids(dueTopics(agreed, topics, NOW))).toEqual(['a', 'b']);
    expect(ids(dueTopics(agreed, topics, NOW, { running: 1 }))).toEqual(['a']);
    let state = ['a', 'b', 'c'].reduce((next, id) => recordSearch(next, id, true, NOW), agreed);
    expect(dueTopics(state, topics, NOW + 10 * 60_000)).toEqual([]);
    expect(ids(dueTopics(state, topics, NOW + 10 * 60_000, { returning: true }))).toEqual(['a', 'b']);
    expect(dueTopics(state, topics, NOW + SEARCH_EVERY)).toHaveLength(2);
    state = recordSearch(recordSearch(state, 'a', false, NOW), 'a', false, NOW);
    expect(dueTopics(state, [topics[0]], NOW + 9 * 60_000, { returning: true })).toEqual([]);
    expect(ids(dueTopics(state, [topics[0]], NOW + 10 * 60_000))).toEqual(['a']);
    for (let n = 0; n < 12; n += 1) state = recordSearch(state, 'a', false, NOW);
    expect(dueTopics(state, [topics[0]], NOW + 3.9 * HOUR)).toEqual([]);
    expect(ids(dueTopics(state, [topics[0]], NOW + 4 * HOUR))).toEqual(['a']);
  });
});
