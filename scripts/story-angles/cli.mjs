#!/usr/bin/env node
// Measures the shared angles against what the app finds today. From the repository's folder:
//   node --experimental-transform-types --no-warnings --import ./scripts/story-angles/loader.mjs scripts/story-angles/cli.mjs <command>
// groups --in EDITIONS --out FILE --use tuning|unseen      the events of the saved editions, by day (see ../story-ranking)
// sheet  --groups FILE --name NAME [--count N] [--seed N]  a sheet for judging, in labels/
// score  --name NAME [--failures]                          today's detectors beside the new module, on judged groups
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const text = { type: 'string' };
const { values: options, positionals: [command] } = parseArgs({ allowPositionals: true, options: { in: text, out: text, use: text, groups: text, name: text, count: text, seed: text, failures: { type: 'boolean' } } });
const LABELS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'labels');
const need = name => options[name] || (console.error(`Missing --${name}`), process.exit(2));

if (command === 'groups') {
  const { collectGroups } = await import('./groups.mjs');
  const groups = collectGroups(need('in'), { use: need('use') });
  fs.writeFileSync(need('out'), JSON.stringify(groups));
  console.log(`${groups.length} events, ${groups.reduce((sum, group) => sum + group.reports.length, 0)} reports`);
} else if (command === 'sheet') {
  const { sampleGroups, writeSheet } = await import('./sheets.mjs');
  writeSheet(LABELS, need('name'), sampleGroups(JSON.parse(fs.readFileSync(need('groups'), 'utf8')), { count: Number(options.count) || 50, seed: options.seed || 1 }));
} else if (command === 'score') {
  const [{ readLabels }, { scoreAngles, reportRows }, { readAngles }, old] = await Promise.all([import('./sheets.mjs'), import('./score.mjs'), import('../../src/services/storyAngles/index.js'), import('./old.mjs')]);
  const file = path.join(LABELS, need('name'));
  const groups = JSON.parse(fs.readFileSync(`${file}.groups.json`, 'utf8'));
  const labels = [...readLabels(`${file}.labels.txt`, groups).values()];
  const fresh = group => ({ angles: readAngles(group.reports, { lead: group.lead, links: group.links }).angles.map(angle => ({ kind: angle.kind, aspects: [angle.aspect], speaker: angle.speaker, stance: angle.stance, reports: angle.evidence.map(one => one.report), text: angle.evidence[0].text })) });
  const runs = [['Shared module', fresh], ['Insight adapter', old.newInsight], ['Critique adapter', old.newCritique], ['Insight today', old.oldInsight], ['Critique today', old.oldCritique], ['Critique, given all reports', old.oldViews]].map(([name, run]) => ({ name, ...scoreAngles(labels, groups.map(run)) }));
  console.log(`| ${groups.length} events | ${runs.map(run => run.name).join(' | ')} |\n|---|${runs.map(() => '---').join('|')}|`);
  for (const row of reportRows(runs)) console.log(`| ${row.join(' | ')} |`);
  console.log(`| Shown from a wrongly joined report | ${runs.map(run => run.sum.onWrongJoin).join(' | ')} |`);
  const wrong = labels.reduce((sum, label) => sum + label.wrong.size, 0);
  console.log(`\nWrong joins that came from the grouping: ${wrong} of ${groups.reduce((sum, group) => sum + group.reports.length - 1, 0)} joined reports.`);
  if (options.failures) console.log(`\n${runs[0].failures.join('\n')}`);
} else {
  console.error('Commands: groups, sheet, score. See the top of this file.');
  process.exit(2);
}
