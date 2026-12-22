// Groups different publishers' reports of one story. Used by Following and the
// Hub. This is display grouping only: read state, alerts and exact-copy
// removal keep using sameFollowingStory and buzzArticleIdentity.

const HOUR = 3_600_000;

const STOP = new Set(`a an the and or but if of at by for with about against between into through during before after above below to from up down in out on off over under again
then once here there when where why how all any both each few more most other some such no nor not only own same so than too very can will just should now is are was were be been being have has
had do does did doing would could may might must it its this that these those he she they them his her their we our you your i my me who whom which what as says say said saying claims claim
report reports reported reportedly according news latest live update updates watch video exclusive explained explainer breaking today new here's heres know everything amid after ahead set get gets
got make makes made take takes big first one two three day days week year years vs v via per like likely`.split(/\s+/));

const FOLD = { captaincy: 'captain', skipper: 'captain', centuries: 'century', ton: 'century', odis: 'odi', t20is: 't20i', pm: 'minister', pact: 'deal', agreement: 'deal', accord: 'deal',
  dies: 'death', died: 'death', dead: 'death', deaths: 'death', killed: 'death', kills: 'death', polls: 'election', poll: 'election', elections: 'election', probe: 'investigation', probes: 'investigation',
  married: 'wedding', marry: 'wedding', weddings: 'wedding', halts: 'stop', halt: 'stop', halted: 'stop', stops: 'stop', stopped: 'stop', pauses: 'stop', paused: 'stop', shuts: 'stop', shut: 'stop',
  suspends: 'stop', suspended: 'stop', acquires: 'acquire', acquisition: 'acquire', buys: 'acquire', purchase: 'acquire', resigns: 'resign', resignation: 'resign', resignations: 'resign' };

function stem(word) {
  if (Object.hasOwn(FOLD, word)) return FOLD[word];
  if (!/^[a-z]{5,}$/.test(word)) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(?:ss|us|is)$/.test(word)) return word;
  let out = word;
  if (out.endsWith('s')) out = out.slice(0, -1);
  if (out.length > 6 && out.endsWith('ing')) out = out.slice(0, -3);
  else if (out.length > 5 && out.endsWith('ed')) out = out.slice(0, -2);
  if (out.length > 5 && out.endsWith('e')) out = out.slice(0, -1);
  return Object.hasOwn(FOLD, out) ? FOLD[out] : out;
}

export function storyWords(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/'s\b/g, '')
    .replace(/(\d)[,](\d)/g, '$1$2')
    .split(/[^\p{L}\p{M}\p{N}.]+/u).map(word => word.replace(/^\.+|\.+$/g, ''))
    .filter(word => word && !STOP.has(word) && (word.length > 1 || /\p{N}/u.test(word))).map(stem);
}

// Everyday headline words: weak evidence on their own.
const GENERIC = new Set(['play', 'player', 'team', 'seri', 'series', 'match', 'plan', 'record', 'minister', 'india', 'indian', 'deal', 'stop', 'sign', 'open', 'company',
  'people', 'world', 'top', 'best', 'full', 'final', 'start', 'launch', 'show', 'post', 'live', 'model', 'time', 'use', 'back', 'next', 'high', 'low', 'miss', 'call', 'film',
  'movie', 'price', 'share', 'state', 'govt', 'government', 'court', 'police', 'man', 'woman', 'fan', 'off', 'near', 'co', 'help'].map(stem));

const OPPOSITES = [
  [/\b(?:reject|den(?:y|ies|ied)|dismiss|block|refus|quash|strikes? down|turns? down|defeat(?:s|ed)? (?:bill|motion))/i, /\b(?:accept|grant|approv|clear(?:s|ed)\b|pass(?:es|ed)\b|uphold|upheld|allow)/i],
  [/\b(?:shuts?|clos(?:e|es|ed|ure)|halt|suspend|ground(?:s|ed)\b)/i, /\b(?:reopen|resum|restor|restart)/i],
  [/\b(?:ris(?:e|es|ing)|rose|rais(?:e|es|ed)|increas|gain|jump|surg|climb|soar)/i, /\b(?:fall|fell|reduc|decreas|drop|cuts?\b|slump|slid|plung|crash|tumbl)/i],
  [/\b(?:wins?|won|beats?|victory)\b/i, /\b(?:loses?|lost|defeated by)\b/i],
  [/\b(?:acquitted|not guilty|freed|bail granted|gets bail)\b/i, /\b(?:convicted|guilty|sentenced|jailed|bail denied|denied bail)\b/i],
];
const NEGATED = /\b(?:not|never|no longer|won't|isn't|didn't|denies|denied)\b/i;
const matchAll = (text, regex) => new Set([...text.matchAll(regex)].map(hit => hit[0].toLowerCase().replace(/\s+/g, ' ')));
const disjoint = (a, b) => a.size > 0 && b.size > 0 && ![...a].some(value => b.has(value));

const ROLE = '(?:captain|vice-captain|coach|manager|ceo|chief|chairman|chairperson|president|minister|governor|director|ambassador|principal|boss)';
const APPOINTED = new RegExp(`^((?:\\p{Lu}[\\p{L}.'-]*\\s+){1,3})(?:(?:is|was|has been|re)[\\s-]?)?(?:named|appointed|confirmed as|unveiled as|elected|sworn in)\\b.{0,60}\\b${ROLE}\\b`, 'iu');

/** Who got the job: "Pooran named LSG captain" gives pooran. */
function appointee(text) {
  const found = APPOINTED.exec(text)?.[1].trim().split(/\s+/) || [];
  // The pattern ignores case, so check here that these really are names.
  return new Set(found.every(word => /^\p{Lu}/u.test(word)) ? storyWords(found.join(' ')).filter(word => !GENERIC.has(word) && !NOT_A_PERSON.has(word)) : []);
}
const NOT_A_PERSON = new Set(['captain', 'coach', 'skipper', 'squad', 'manager', 'boss', 'successor', 'replacement', 'former', 'ex']);

/** Facts that make two similar headlines different stories. */
function facts(title) {
  const text = title.replace(/[\u2010-\u2015]/g, '-');
  return {
    text,
    // Scorelines and matches: "2-1", "IND vs ZIM", "3rd ODI", "Day 4".
    scores: matchAll(text, /\b\d{1,3}-\d{1,3}\b(?!-)/g),
    fixtures: matchAll(text, /\b[A-Z][\w-]*\s+(?:vs?\.?|versus)\s+[A-Z][\w-]*/gi),
    ordinals: matchAll(text, /\b\d+(?:st|nd|rd|th)\s+(?:odi|t20i?|test|match|phase|round|edition|quarter)\b|\b(?:first|second|third|fourth|fifth)\s+(?:odi|t20i?|test|phase|round)\b|\bday\s+\d+\b|\bq[1-4]\b/gi),
    sides: OPPOSITES.map(([left, right]) => [left.test(text), right.test(text)]),
    negated: NEGATED.test(text),
    appointee: appointee(text),
  };
}

function conflicts(a, b) {
  if (disjoint(a.scores, b.scores) || disjoint(a.fixtures, b.fixtures) || disjoint(a.ordinals, b.ordinals)) return true;
  // The same job title at two teams, given to two people.
  if (disjoint(a.appointee, b.appointee)) return true;
  return a.sides.some(([left, right], index) => {
    const [otherLeft, otherRight] = b.sides[index];
    // A headline naming both sides ("rejected, then approved") conflicts with neither.
    return (left && !right && otherRight && !otherLeft) || (right && !left && otherLeft && !otherRight);
  });
}

/**
 * "Rohit" and "Sharma" are one fact, not two. Words that nearly always sit next
 * to each other in this batch are folded into one subject.
 */
function subjects(docs) {
  const alone = new Map();
  const pairs = new Map();
  for (const words of docs) {
    new Set(words).forEach(word => alone.set(word, (alone.get(word) || 0) + 1));
    new Set(words.slice(1).map((word, index) => `${words[index]} ${word}`)).forEach(pair => pairs.set(pair, (pairs.get(pair) || 0) + 1));
  }
  const owner = new Map();
  [...pairs].filter(([pair, count]) => {
    const [left, right] = pair.split(' ');
    return count >= 3 && left !== right && count >= 0.6 * Math.max(alone.get(left), alone.get(right));
  }).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).forEach(([pair]) => {
    const [left, right] = pair.split(' ');
    if (!owner.has(left) && !owner.has(right)) { owner.set(left, pair); owner.set(right, pair); }
  });
  return owner;
}

function vectorise(reports, ignored) {
  const titles = reports.map(report => storyWords(report.title).filter(word => !ignored.has(word)));
  const owner = subjects(titles);
  const docs = reports.map((report, at) => {
    const terms = new Map();
    const words = titles[at].map(word => owner.get(word) || word).filter((word, index, all) => word !== all[index - 1]);
    words.forEach((word, index) => {
      terms.set(word, GENERIC.has(word) ? 0.45 : 1);
      if (index) terms.set(`${words[index - 1]}+${word}`, OPTIONS.pairWeight);
    });
    // Aggregator feeds repeat the headline as the summary; only use real ones.
    const summary = report.summary && !String(report.summary).startsWith(String(report.title).slice(0, 40)) ? storyWords(String(report.summary).slice(0, 240)) : [];
    for (const raw of summary) {
      const word = owner.get(raw) || raw;
      if (!ignored.has(raw) && !terms.has(word)) terms.set(word, 0.3);
    }
    return terms;
  });
  const seen = new Map();
  for (const terms of docs) for (const term of terms.keys()) seen.set(term, (seen.get(term) || 0) + 1);
  const total = docs.length;
  return docs.map(terms => {
    const out = new Map();
    for (const [term, weight] of terms) {
      // Capped, so one-off words cannot drown what the reports have in common.
      const rarity = Math.min(OPTIONS.rarityCap, Math.log((total + 2) / (seen.get(term) + 0.5)));
      if (rarity > 0) out.set(term, weight * rarity);
    }
    return out;
  });
}

const OPTIONS = { rarityCap: 2.4, threshold: 0.3, sameSource: 0.5, gapHours: 240, minShared: 2, pairWeight: 0.25 };

const norm = vector => Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0)) || 1;

function similarity(a, b) {
  const [small, large] = a.vector.size <= b.vector.size ? [a, b] : [b, a];
  let dot = 0;
  let shared = 0;
  for (const [term, value] of small.vector) {
    const other = large.vector.get(term);
    if (other) { dot += value * other; if (!term.includes('+') && !GENERIC.has(term)) shared += 1; }
  }
  if (shared < OPTIONS.minShared) return 0;
  const gap = Math.max(0, Math.max(a.from, b.from) - Math.min(a.to, b.to)) / HOUR;
  // One site repeating a headline shape ("Dream11 prediction…") is a series, not a story.
  const sameSource = a.sources.size === 1 && b.sources.size === 1 && [...a.sources][0] === [...b.sources][0];
  return (dot / (a.norm * b.norm)) * Math.max(0.4, 1 - gap / OPTIONS.gapHours) * (sameSource ? OPTIONS.sameSource : 1);
}

function merge(a, b) {
  const vector = new Map(a.vector);
  for (const [term, value] of b.vector) vector.set(term, (vector.get(term) || 0) + value);
  return { members: [...a.members, ...b.members], vector, norm: norm(vector), from: Math.min(a.from, b.from), to: Math.max(a.to, b.to),
    sources: new Set([...a.sources, ...b.sources]), facts: [...a.facts, ...b.facts] };
}

/**
 * Returns arrays of the given reports, largest evidence first within each.
 * Agglomerative on cluster centroids: the shared vocabulary of a growing story
 * dominates, so a stray word in one headline cannot chain two stories together.
 */
export function groupStoryReports(reports, { ignoreWords = [], threshold = OPTIONS.threshold } = {}) {
  const list = (Array.isArray(reports) ? reports : []).filter(report => report && String(report.title || '').trim());
  if (list.length < 2) return list.map(report => [report]);
  const ignored = new Set(ignoreWords.flatMap(storyWords));
  let clusters = vectorise(list, ignored).map((vector, index) => {
    const at = Number(list[index].publishedAt) || 0;
    return { members: [index], vector, norm: norm(vector), from: at, to: at, sources: new Set([String(list[index].source || '').toLowerCase()]), facts: [facts(String(list[index].title))] };
  });
  const allowed = (a, b) => !a.facts.some(left => b.facts.some(right => conflicts(left, right)));
  const scoreOf = (a, b) => { const score = similarity(a, b); return score >= threshold && allowed(a, b) ? score : 0; };
  // best[i] = strongest partner with a higher position; refreshed only when needed.
  const bestFor = index => {
    let top = { score: 0, with: -1 };
    for (let other = index + 1; other < clusters.length; other += 1) {
      if (!clusters[other]) continue;
      const score = scoreOf(clusters[index], clusters[other]);
      if (score > top.score) top = { score, with: other };
    }
    return top;
  };
  const best = clusters.map((_, index) => bestFor(index));
  for (;;) {
    let at = -1;
    for (let index = 0; index < best.length; index += 1) if (clusters[index] && best[index].score > 0 && (at < 0 || best[index].score > best[at].score)) at = index;
    if (at < 0) break;
    const gone = best[at].with;
    clusters[at] = merge(clusters[at], clusters[gone]);
    clusters[gone] = null;
    best[gone] = { score: 0, with: -1 };
    for (let index = 0; index < clusters.length; index += 1) {
      if (!clusters[index]) continue;
      if (index === at || best[index].with === gone || best[index].with === at) best[index] = bestFor(index);
      else if (index < at) {
        const score = scoreOf(clusters[index], clusters[at]);
        if (score > best[index].score) best[index] = { score, with: at };
      }
    }
  }
  clusters = clusters.filter(Boolean);
  return clusters.map(cluster => cluster.members.sort((a, b) => a - b).map(index => list[index]));
}

export const __storyGroupingInternalsForTest = { OPTIONS, conflicts, facts, storyWords };
