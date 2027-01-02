// The angles of one event. Input: the reports of that event. Output: what the event is about, what each
// report adds to it, who takes a position, and how many separate publishers stand behind each.
// A plain report of the facts is the base, not an angle. Insight and the Top Stories critique only choose and present.
import { independentReportingOrigins } from '../breakingNewsIntelligence.js';
import { newsUrl } from '../newsStoryIdentity.js';
import settings from './settings/angles.json' with { type: 'json' };
import { aspectLabel, aspectsOf } from './aspects.js';
import { kindOf } from './kinds.js';
import { isTitleCase, readPassages, wordsOf } from './passages.js';
import { trace } from './trace.js';
import { stanceLabel, viewsIn } from './views.js';

const COMMON = new Set(settings.common.split(' '));
const stem = word => word.toLowerCase().replace(/(?:ies|es|s|ed|ing)$/, '').slice(0, 9);
const keywords = text => new Set(wordsOf(text).filter(word => word.length > 2 && !COMMON.has(word.toLowerCase())).map(stem));
const shareOf = (a, b) => { const both = [...a].filter(word => b.has(word)); return { both, share: both.length / Math.max(1, Math.min(a.size, b.size)) }; };
const alike = (a, b) => { const same = [...a].filter(word => b.has(word)).length; return same / Math.max(1, new Set([...a, ...b]).size); };

function read(report, index) {
  const text = readPassages(report);
  return { index, report, ...text, head: keywords(text.title), all: keywords(`${text.title} ${text.summary}`), body: keywords(text.summary) };
}

/** The same text printed by several publishers, or twice by one. */
function copyOf(row, earlier) {
  return earlier.find(other => (newsUrl(row.report) && newsUrl(row.report) === newsUrl(other.report)) || alike(row.head, other.head) >= settings.copy.headline || (row.body.size > 9 && other.body.size > 9 && alike(row.body, other.body) >= settings.copy.summary)) || null;
}

/** Words written with a capital, or never with one, in the group's running text. */
function spelling(rows) {
  const [upper, lower] = [new Set(), new Set()];
  for (const { passages } of rows) for (const { text } of passages) {
    if (isTitleCase(text)) continue;
    wordsOf(text).forEach((word, at) => { if (/^\p{Ll}/u.test(word)) lower.add(word.toLowerCase()); else if (at && /^\p{Lu}/u.test(word)) upper.add(stem(word)); });
  }
  return { upper, lower };
}

const STORM = new RegExp(settings.storms, 'giu');
const stormsIn = row => new Set([...`${row.title}. ${row.summary}`.matchAll(STORM)].filter(([, name]) => /^\p{Lu}/u.test(name)).map(([, name]) => name.toLowerCase()));

/** Does this report tell of the same event as the others? A missing angle is better than one on the wrong story. */
function belongs(row, others, { upper, lower }, weak) {
  const rest = new Set(others.flatMap(other => [...other.all]));
  const { both } = shareOf(row.all, rest);
  const head = shareOf(row.head, rest);
  const names = both.filter(word => upper.has(word) || !lower.has(word));
  // A storm has a name. A report that names only another storm tells of another storm.
  const [mine, theirs] = [stormsIn(row), new Set(others.flatMap(other => [...stormsIn(other)]))];
  if (mine.size && theirs.size && ![...mine].some(name => theirs.has(name))) return { ok: false, detail: `${[...mine].join(', ')}, not ${[...theirs].join(', ')}` };
  const need = settings.sharedWithStory;
  const least = weak ? settings.weakJoins : need;
  return { ok: names.length >= need.names && ((both.length >= least.words && head.share >= least.share) || (weak && both.length >= least.enough)), detail: `${both.length} words shared, ${Math.round(head.share * 100)}% of the headline: ${both.slice(0, 5).join(', ')}` };
}

const oneName = word => settings.sameSpeaker[word.toLowerCase()] || word.toLowerCase();
const sameSpeaker = (a, b) => { const [x, y] = [a, b].map(name => wordsOf(name).filter(word => /^\p{Lu}/u.test(word)).map(oneName)); return x.some(word => word.length > 2 && y.includes(word)) && (x.at(-1) === y.at(-1) || x.every(word => y.includes(word)) || y.every(word => x.includes(word))); };

/** The reports that only a weak join ties to the card's own report. `links`: [{ from, to, rule, detail }] of the grouping. */
export function doubtfulReports(links = [], count = 0, lead = 0) {
  const { rules, alike: least } = settings.weakJoins;
  const sure = links.filter(({ rule, detail }) => !rules.includes(rule) || Number(/alike (\d?\.\d+)/.exec(detail || '')?.[1] ?? 0) >= least);
  const reached = new Set([lead]);
  for (let grown = true; grown;) { grown = false; for (const { from, to } of sure) if (reached.has(from) !== reached.has(to)) { reached.add(from).add(to); grown = true; } }
  return Array.from({ length: count }, (_, at) => at).filter(at => !reached.has(at));
}

/**
 * readAngles(reports, { lead, links, doubtful })
 * `lead`: index of the report the card shows. `doubtful`: indexes that the grouping itself is unsure of, which must share more words, read from its `links` when it gives them.
 * Returns { base, event, angles, leftOut, trace }. base: the aspects of the event itself; event: the card's own headline. An angle: { kind: 'aspect' | 'view', aspect, label, stance, speaker, evidence, publishers, trace }.
 */
export function readAngles(reports = [], { lead = 0, links = null, doubtful = links ? doubtfulReports(links, reports.length, lead) : [] } = {}) {
  const rows = reports.map(read).filter(row => row.title);
  const notes = [];
  const leftOut = [];
  const known = spelling(rows);
  const first = rows.find(row => row.index === lead) || rows[0];
  if (!first) return { base: [], event: null, angles: [], leftOut, trace: notes };
  const kept = [first];
  for (const row of rows) {
    if (row === first) continue;
    const fit = belongs(row, [first, ...rows.filter(other => other !== row && other !== first)], known, doubtful.includes(row.index));
    const why = fit.ok ? '' : 'a doubtful join';
    if (why) { leftOut.push({ report: row.index, reason: why }); notes.push(trace('join', `report ${row.index} left out, ${why}`, fit.detail)); continue; }
    kept.push(row);
  }
  const originals = [];
  for (const row of kept) {
    const same = copyOf(row, originals);
    // The same headline over other words below it: only what those words add is read.
    if (same && row.body.size > 9 && newsUrl(row.report) !== newsUrl(same.report) && alike(row.body, same.body) < settings.copy.summary) {
      notes.push(trace('copy', `the headline of report ${row.index} repeats report ${same.index}`));
      originals.push({ ...row, passages: row.passages.filter(({ where }) => where !== 'headline') });
    } else if (same) { leftOut.push({ report: row.index, reason: 'a copy', of: same.index }); notes.push(trace('copy', `report ${row.index} repeats report ${same.index}`)); } else originals.push(row);
  }

  const found = originals.flatMap(row => row.passages.flatMap(({ text, where }) => {
    const views = viewsIn(text, known.lower).map(view => ({ kind: 'view', row, where, ...view, passage: text }));
    return [...views, ...aspectsOf(text, where).filter(hit => !(views.length && ['reaction', 'politics'].includes(hit.aspect))).map(hit => ({ kind: 'aspect', row, where, passage: text, ...hit }))];
  }));

  // What the event itself is about: what most headlines say, else what the card's own headline says first.
  const headlines = new Map();
  for (const { kind, aspect, where, row } of found) if (kind === 'aspect' && where === 'headline') headlines.set(aspect, (headlines.get(aspect) || new Set()).add(row.index));
  const canBase = aspect => !settings.neverBase.includes(aspect);
  let base = [...headlines].filter(([, set]) => set.size / originals.length >= settings.baseShare && (set.size > 1 || originals.length === 1)).map(([aspect]) => aspect).filter(aspect => canBase(aspect) || settings.alsoBase.aspects.includes(aspect));
  for (const hit of found) if (hit.kind === 'aspect' && hit.row === first && hit.where === 'headline' && (canBase(hit.aspect) || settings.headlineBase.includes(hit.aspect)) && !base.includes(hit.aspect)) base.push(hit.aspect);
  const count = new Map();
  for (const hit of found) if (hit.kind === 'aspect' && canBase(hit.aspect)) count.set(hit.aspect, (count.get(hit.aspect) || new Set()).add(hit.row.index));
  const { share: most, reports: least } = settings.toldByMost;
  for (const [aspect, set] of count) if (set.size >= least && set.size / originals.length >= most && !base.includes(aspect)) base.push(aspect);
  base = base.filter(aspect => !base.includes(settings.answers[aspect]));
  for (const [part, whole] of Object.entries(settings.comesWith)) if (part !== 'about' && base.includes(whole) && !base.includes(part)) base.push(part);
  if (!base.length) {
    base = [...count].sort((a, b) => b[1].size - a[1].size).slice(0, 1).map(([aspect]) => aspect);
  }
  notes.push(trace('base', base.length ? base.join(', ') : 'plain report', `${originals.length} reports with their own words`));

  const angles = new Map();
  const put = (key, hit, start) => {
    const angle = angles.get(key) || { ...start, evidence: [], trace: [] };
    if (!angle.evidence.some(entry => entry.report === hit.row.index)) {
      angle.evidence.push({ report: hit.row.index, url: hit.row.report.url || hit.row.report.link || '', source: hit.row.report.source || hit.row.report.publisher || '', text: hit.passage, where: hit.where, reportKind: kindOf(hit.row.title) });
      angle.trace.push(trace(hit.kind, hit.kind === 'view' ? `${hit.speaker}: ${hit.stance}, ${hit.rule}` : `${hit.aspect}, ${hit.rule}`, `"${hit.text}" in the ${hit.where} of report ${hit.row.index}`));
    }
    angles.set(key, angle);
  };
  for (const hit of found) {
    if (hit.kind === 'view') {
      const same = [...angles].find(([, angle]) => angle.kind === 'view' && angle.stance === hit.stance && sameSpeaker(angle.speaker, hit.speaker));
      put(same ? same[0] : `view ${hit.speaker} ${hit.stance}`, hit, { kind: 'view', aspect: 'reaction', label: stanceLabel(hit.stance), stance: hit.stance, speaker: hit.speaker });
    } else if (!base.includes(hit.aspect)) put(hit.aspect, hit, { kind: 'aspect', aspect: hit.aspect, label: aspectLabel(hit.aspect), stance: null, speaker: null });
  }
  const list = [...angles.values()].map(angle => ({ ...angle, publishers: independentReportingOrigins(angle.evidence.map(({ report }) => reports[report])) }));
  return { base, event: { report: first.index, text: first.title, where: 'headline', reportKind: kindOf(first.title) }, angles: list, leftOut, trace: notes };
}
