// What several publishers are writing about right now, as topics a reader can open.
// Two reports share a topic when both headlines name the same person, place or
// thing and share at least one more word that says what happened.
import { storyWords } from './storyGrouping.js';

const HOUR = 3_600_000;
const HALF_LIFE_HOURS = 10;
const MAX_AGE_HOURS = 36;
const MIN_PUBLISHERS = 2;
const SUMMARY_CHARS = 300;
/** A name in more headlines than this is in the news for several reasons at once. */
const COMMON_NAME = 7;

const wordSet = text => new Set(storyWords(text));

/** Names that many stories share. On their own they do not make a topic. */
const BROAD = wordSet(`india indian bharat us usa america american uk britain british china chinese pakistan pakistani iran iranian iraq iraqi israel israeli russia russian ukraine europe european eu un
  japan germany german france french australia australian canada bangladesh afghanistan syria lebanon turkey gaza sri lanka nepal korea korean england africa asia gulf middle east west south north asian arab oman omani muscat uae dubai saudi qatar kuwait bahrain
  tamil nadu tn chennai trichy tiruchi tiruchirappalli madurai coimbatore salem madras delhi mumbai bengaluru bangalore hyderabad kolkata kerala karnataka andhra telangana maharashtra gujarat bengal punjab bihar pradesh up
  parliament lok sabha rajya assembly congress bjp dmk aiadmk tvk nda gop
  odi t20 t20i ipl icc bcci cricket football olympic olympics hockey bollywood hollywood tollywood kollywood ott netflix space nasdaq nifty sensex nse bse rbi sebi
  ai google apple microsoft amazon meta christmas`);
/** Words that say nothing about which story is meant. */
const PLAIN = wordSet(`die dies died dead death toll kill kills killed injured hurt attack attacks arrest arrested held case accused charge police officials official people man woman men women child children girl boy student students
  plan plans planned meet meets meeting talks talk visit visits deal launch launches launched open opens opened start starts begin begins end ends close win wins won lose lost beat beats record high low rise rises fall falls fell
  number million billion crore cr lakh rs percent cent time times month months hour hours moment morning night first second third last next final full best top big major key good bad great real free old young long
  call calls warn warns urge urges seek seeks ask asks tell tells told want wants need needs move moves turn turns help helps keep keeps hold holds run runs stop stops join joins leave leaves return returns back
  review reviews photo photos picture pictures live opinion analysis fact facts quick guide list check here more story stories question answer reason reasons thing things way ways life home family
  film films movie movies actor actors actress star stars season series episode trailer song songs fan fans release releases released confirmed cast role match matches team teams player players captain squad game games
  score scores world country city state states national international global local district north south east west northern southern eastern western
  price prices share shares stock stocks market markets company firm work works working service services project projects public special issue issues order orders action step steps impact impacts amount
  use uses using bring brings give gives show shows find finds found look looks see sees face faces hit hits put puts set sets reveal reveals announce announces announced confirm confirms inside against without within across don won t s
  supreme high court courts central centre government govt union house senate white ministry minister ministers prime chief deputy pm cm mp mla president ceo leader leaders party police sultan majesty king queen excellency air force army
  premier league cup test trophy bank banks rupee dollar ipo gst sir dr mr mrs st al
  january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec
  director group committee corporation authority commission department university college school hospital institute industry building road roads station airport project winter summer session
  new year day eve monday tuesday wednesday thursday friday saturday sunday mon tue wed thu fri sat sun am`);

/** Headline verbs. A topic is called "OpenAI", not "OpenAI shuts". */
const VERBS = wordSet(`accept accuse add aim allow appoint approve back ban blast block break call clear clinch complete create cut defend demand deny draw drop earn edge extend eye fear fight file fire float follow form
  gain give grab halt honour honor host inherit introduce issue join land lead lift name nab order oust pass pay pick pledge power praise promise propose push quash quit raise receive recover recruit reject release rescue resign restrict resume retain retire review rise rule
  sack scrap score seal secure seek seize send sentence serve shut sign sink slam slash spark stay summon surge suspend swear target tease threaten top trigger unveil update veto visit vote vow walk warn weigh among amid`);
/** One headline about many stories, and pages that come back every day. */
const NO_TOPIC = new RegExp(`\\b(?:digest|news wrap|top (?:news|headlines|stories)|this week in|week in pictures|quiz|crossword|wordle|horoscope|rasi ?palan|panchang(?:am)?|lottery (?:result|sambad)s?`
  + '|(?:gold|silver|petrol|diesel|fuel) (?:rate|price)s?(?=.*\\btoday\\b)|(?:rate|price)s? of (?:gold|silver)(?=.*\\btoday\\b)|how to watch|where to watch)\\b', 'i');

const timeOf = story => {
  const raw = story?.publishedAt ?? story?.timestamp ?? story?.pubDate ?? story?.date;
  const number = Number(raw);
  if (Number.isFinite(number) && number > 0) return number < 10_000_000_000 ? number * 1000 : number;
  return Date.parse(raw) || 0;
};
const plainText = value => String(value ?? '').replace(/<[^>]+>/g, ' ').replace(/&#0?39;|&[lr]squo;/g, '’')
  .replace(/&quot;|&[lr]dquo;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** The publisher's own words, without the feed's footer, cut at a word. */
function shortSummary(value) {
  const text = plainText(value).replace(/\s*(?:The post .{0,200}(?:appeared first on|$)|(?:Read more|Continue reading)\b).*$/i, '').trim();
  return text.length <= SUMMARY_CHARS ? text : `${text.slice(0, SUMMARY_CHARS).replace(/\s+\S*$/, '').replace(/[,;:–—-]+$/, '')}…`;
}
/** "El Niño" and "El Nino" are the same words. Tamil and other scripts keep their marks. */
const wordsOf = text => storyWords(text.normalize('NFD').replace(/(?<=[a-z])[\u0300-\u036f]/gi, ''));
/** The same for single words. They repeat a lot, so each is worked out once per run. */
function wordReader() {
  const known = new Map();
  return word => {
    let keys = known.get(word);
    if (!keys) known.set(word, keys = wordsOf(word));
    return keys;
  };
}
const isNumber = word => /^[\d.]+$/.test(word);
const countPublishers = rows => new Set(rows.map(row => row.publisher)).size;

/** "Two Men Arrested For Poisoning Leopards": capitals say nothing here. */
function inTitleCase(title) {
  const words = title.split(/\s+/).filter(word => /\p{L}{4,}/u.test(word));
  return words.length > 3 && words.filter(word => /^\P{L}*\p{Lu}/u.test(word)).length / words.length > 0.7;
}

/** Words written with a capital inside sentences are names. */
function findNames(rows, readWord) {
  // Only a word that several headlines share can join them.
  const uses = new Map();
  for (const row of rows) for (const word of row.words) uses.set(word, (uses.get(word) || 0) + 1);
  const seen = new Map();
  for (const row of rows) {
    for (const text of [inTitleCase(row.title) ? '' : row.title, row.summary]) {
      for (const sentence of text.split(/[.!?:;|“”"‘–—]\s*/)) {
        for (const word of sentence.trim().split(/[\s,()]+/).slice(1)) {
          if (!/^\p{L}/u.test(word)) continue;
          const capital = /^\p{Lu}/u.test(word);
          for (const key of readWord(word)) {
            if (!(uses.get(key) > 1)) continue;
            const count = seen.get(key) || { capital: 0, small: 0 };
            count[capital ? 'capital' : 'small'] += 1;
            seen.set(key, count);
          }
        }
      }
    }
  }
  return new Set([...seen].filter(([, count]) => count.capital > 2 * count.small).map(([key]) => key));
}

/** The words that make two reports one topic, or null. `uses` counts the headlines with a word. */
function sharedWords(a, b, names, uses) {
  const words = a.words.filter(word => b.wordSet.has(word));
  if (words.length < 2) return null;
  const own = words.filter(word => !BROAD.has(word) && !isNumber(word));
  if (own.length > 1) return words.some(word => names.has(word)) ? words : null;
  // A name and a country: enough for a rare name, not for a president in every second headline.
  return own.length && names.has(own[0]) && uses(own[0]) <= COMMON_NAME ? words : null;
}

/** Everything in the loaded sections once, newest first. */
function readRows(newsData, now) {
  const seen = new Set();
  const rows = [];
  for (const lane of Object.values(newsData || {})) {
    if (!Array.isArray(lane)) continue;
    for (const story of lane) {
      const title = plainText(story?.title || story?.headline);
      const at = timeOf(story);
      const publisher = String(story?.sourceGroup || story?.source || '').trim().toLowerCase();
      if (!title || NO_TOPIC.test(title) || !publisher || !at || now - at > MAX_AGE_HOURS * HOUR || at - now > HOUR) continue;
      const key = `${publisher}|${title.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const words = [...new Set(wordsOf(title))].filter(word => !PLAIN.has(word));
      rows.push({ title, publisher, at, words, wordSet: new Set(words), source: story.source, url: story.link || story.url || '',
        summary: shortSummary(story.summary || story.description), image: story.imageUrl || '' });
    }
  }
  return rows.sort((a, b) => b.at - a.at);
}

/** The words most of the reports use for it: "Sheikh Hasina", "Mekedatu dam". Empty when they share none. */
function nameTopic(rows, names, readWord) {
  const found = new Map();
  for (const row of rows) {
    const mine = new Set();
    const titled = inTitleCase(row.title);
    // Punctuation and a possessive end a name: "Hasina's | Bangladesh plan".
    for (const part of row.title.split(/[^\p{L}\p{M}\p{N}.'’\s-]+|['’]s?(?=\s|$)/u)) {
      const words = part.split(/\s+/).map(word => word.replace(/^[.'’-]+|[.'’-]+$/g, '')).filter(Boolean);
      for (let from = 0; from < words.length; from += 1) {
        for (let size = 1; size <= 3 && from + size <= words.length; size += 1) {
          const span = words.slice(from, from + size);
          const keys = span.map(word => readWord(word)[0]);
          if (!keys.every(Boolean) || isNumber(keys[size - 1]) || keys.some(key => VERBS.has(key) && !names.has(key))) continue;
          const own = keys.filter(key => !BROAD.has(key) && !PLAIN.has(key) && !isNumber(key));
          const strong = own.filter(key => names.has(key)).length;
          if (!own.length || (size === 1 && (!strong || span[0].length < 4)) || (PLAIN.has(keys[size - 1]) && !strong)) continue;
          const key = keys.join(' ');
          if (mine.has(key)) continue;
          mine.add(key);
          const entry = found.get(key) || { count: 0, strong, size, text: '', titled: true };
          entry.count += 1;
          if (!entry.text || (entry.titled && !titled)) {
            const before = /^(?:New (?:Zealand|York|Jersey|Orleans|Mexico)|(?:North|South|East|West) \p{Lu}.*)$/u.test(`${words[from - 1]} ${span[0]}`) ? `${words[from - 1]} ` : '';
            entry.text = before + span.join(' ');
            entry.titled = titled;
          }
          found.set(key, entry);
        }
      }
    }
  }
  const worth = entry => entry.count * (1 + 0.5 * (entry.size - 1) + 0.2 * entry.strong);
  const [best] = [...found.values()].filter(entry => entry.count > 1 && entry.count >= rows.length / 2.5).sort((a, b) => worth(b) - worth(a));
  return best ? best.text.replace(/^\p{Ll}/u, letter => letter.toUpperCase()) : '';
}

/**
 * Topics that at least two publishers cover, strongest first. Every topic has
 * its reports, so nothing is shown that the reader cannot open.
 */
export function findTrendingTopics(newsData, { now = Date.now(), limit = 8 } = {}) {
  const rows = readRows(newsData, now);
  const readWord = wordReader();
  const names = findNames(rows, readWord);
  const byWord = new Map();
  rows.forEach((row, index) => { for (const word of row.words) byWord.set(word, [...(byWord.get(word) || []), index]); });
  const uses = word => byWord.get(word).length;
  const linked = rows.map((row, index) => {
    const near = new Set(row.words.flatMap(word => (BROAD.has(word) || isNumber(word) ? [] : byWord.get(word))));
    near.delete(index);
    return [...near].flatMap(other => { const words = sharedWords(row, rows[other], names, uses); return words ? [{ other, words }] : []; });
  });

  const free = new Set(rows.keys());
  const topics = [];
  for (;;) {
    let best = null;
    for (const index of free) {
      const near = linked[index].filter(link => free.has(link.other));
      if (!near.length) continue;
      const members = [rows[index], ...near.map(link => rows[link.other])];
      const publishers = countPublishers(members);
      if (publishers < MIN_PUBLISHERS) continue;
      const weight = publishers * 100 + members.length;
      if (!best || weight > best.weight) best = { weight, index, near, publishers };
    }
    if (!best) break;
    const lead = rows[best.index];
    free.delete(best.index);
    for (const link of best.near) free.delete(link.other);
    const others = best.near.sort((a, b) => b.words.length - a.words.length || a.other - b.other).map(link => rows[link.other]);
    const reports = [lead, ...others];
    const latestAt = Math.max(...reports.map(row => row.at));
    const score = (Math.log2(best.publishers) + 0.3 * Math.log2(reports.length)) * 0.5 ** (Math.max(0, now - latestAt) / HOUR / HALF_LIFE_HOURS);
    topics.push({
      id: lead.url || lead.title, label: nameTopic(reports, names, readWord), title: lead.title, latestAt, score, publishers: best.publishers,
      summary: lead.summary, image: reports.find(row => row.image)?.image || '',
      reports: reports.map(({ title, url, source, at }) => ({ title, url, source, at })),
    });
  }
  return topics.sort((a, b) => b.score - a.score || b.latestAt - a.latestAt).slice(0, limit);
}
