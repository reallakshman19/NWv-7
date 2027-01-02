// Sheets for judging the angles of a group without seeing what any detector decided, and the labels that come back.
import fs from 'node:fs';
import path from 'node:path';
import { randomFrom } from '../story-ranking/sheets.mjs';

const MOST_REPORTS = 8;

/** Same seed, same sample: `count` groups, two thirds with three reports or more. */
export function sampleGroups(groups, { count = 50, seed = 1 } = {}) {
  const random = randomFrom(seed);
  const mixed = groups.map(group => [random(), group]).sort((a, b) => a[0] - b[0]).map(([, group]) => group);
  const large = mixed.filter(group => group.reports.length > 2).slice(0, Math.round(count * 2 / 3));
  const small = mixed.filter(group => group.reports.length === 2).slice(0, count - large.length);
  return [...large, ...small].map(trim);
}
const trim = group => {
  if (group.reports.length <= MOST_REPORTS) return group;
  const kept = [group.lead, ...group.reports.keys()].filter((at, index, all) => all.indexOf(at) === index).slice(0, MOST_REPORTS).sort((a, b) => a - b);
  return { ...group, lead: kept.indexOf(group.lead), reports: kept.map(at => group.reports[at]), links: group.links.filter(link => kept.includes(link.from) && kept.includes(link.to)).map(link => ({ ...link, from: kept.indexOf(link.from), to: kept.indexOf(link.to) })) };
};

const plain = text => String(text || '').replace(/<[^>]*(?:>|$)/g, ' ').replace(/&nbsp;|&#\d+;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const sheetText = groups => groups.map((group, at) => `G${at} ${group.day} ${group.section}\n${group.reports.map((row, index) => `  ${index}${index === group.lead ? '*' : ' '} ${row.source}: ${plain(row.title)}${plain(row.summary) && plain(row.summary).slice(0, 40) !== plain(row.title).slice(0, 40) ? ` | ${plain(row.summary).slice(0, 320)}` : ''}`).join('\n')}`).join('\n');

/**
 * G3 base impact/conflict     what the event itself is about
 * G3 wrong 2 5                reports of another event
 * G3 angle 1/4 legal/official reports that add this aspect, and the names it may have
 * G3 view 4 condemns ambassador   a named speaker's position: report, stance, a word of the speaker's name
 * G3 maybe 1 legal            right or not shown, both are fine. Also "maybe 4 view"
 */
// Other words that the first set was judged with.
const SAME = { rejects: 'against', defends: 'for', welcomes: 'for', expects: 'warns' };

export function readLabels(file, groups) {
  const out = new Map(groups.map((_, at) => [at, { base: null, wrong: new Set(), angles: [], views: [], maybe: [] }]));
  for (const line of fs.readFileSync(file, 'utf8').split('\n').map(row => row.replace(/#.*/, '').trim()).filter(Boolean)) {
    const [name, what, ...rest] = line.split(/\s+/);
    const label = out.get(Number(name.slice(1)));
    const numbers = text => text.split('/').map(Number);
    const known = list => list.every(at => groups[Number(name.slice(1))]?.reports[at]);
    if (!label) throw new Error(`cannot read "${line}"`);
    if (what === 'base') label.base = rest[0].split('/');
    else if (what === 'wrong' && known(rest.map(Number))) rest.forEach(at => label.wrong.add(Number(at)));
    else if (what === 'angle' && known(numbers(rest[0]))) label.angles.push({ reports: numbers(rest[0]), aspects: rest[1].split('/') });
    else if (what === 'view' && known(numbers(rest[0]))) label.views.push({ reports: numbers(rest[0]), stances: rest[1].split('/').map(word => SAME[word] || word), speaker: rest.slice(2).join(' ').toLowerCase() });
    else if (what === 'maybe' && known(numbers(rest[0]))) label.maybe.push({ reports: numbers(rest[0]), aspects: rest[1].split('/') });
    else throw new Error(`cannot read "${line}"`);
  }
  return out;
}

export function writeSheet(dir, name, groups) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.groups.json`), `[\n${groups.map(group => JSON.stringify(group)).join(',\n')}\n]\n`);
  fs.writeFileSync(path.join(dir, `${name}.sheet.txt`), `${sheetText(groups)}\n`);
}
