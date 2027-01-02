#!/usr/bin/env node
// Measures the new Main page story ranking on saved editions. Start it from the repository's folder:
//   node --import ./scripts/story-ranking/loader.mjs scripts/story-ranking/cli.mjs <command> [options]
// extract --out DIR                                      every saved edition from git history
// days    --in DIR                                       the days and what each may be used for
// replay  --in DIR --out RUN [choice] [--labels LABELS]  both rankings on the chosen editions, and on the labelled ones
// sheet   lists|pairs|dates --run RUN --out LABELS [choice] [--name N] [--count N] [--seed N]
// score   --run RUN --labels LABELS --out REPORT [--use tuning|unseen|final] [--failures]
//         rates for any days; the list of failures only for tuning days, unless --failures asks for it
// show    --run RUN --edition ID                         the visible cards of one edition, old beside new
// [choice] is any of --use tuning|unseen|final, --days D,D, --editions ID,ID, --per-day N
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { chooseEditions, extractEditions, listEditions, muscatDay, readEdition, useOfDay } from './editions.mjs';

const text = { type: 'string' };
const { values: options, positionals: [command, what] } = parseArgs({ allowPositionals: true, options: { in: text, out: text, run: text, labels: text, use: text, days: text, editions: text, edition: text, 'per-day': text, name: text, count: text, seed: text, failures: { type: 'boolean' } } });
const need = name => options[name] || (console.error(`Missing --${name}`), process.exit(2));
const resultsOf = dir => new Map(fs.readdirSync(dir).filter(name => /^\d+\.json$/.test(name)).map(name => [name.slice(0, -5), path.join(dir, name)]));
const editionsOf = sheet => (sheet.edition ? [sheet.edition] : (sheet.pairs || sheet.rows).map(row => row.edition));
const load = file => JSON.parse(fs.readFileSync(file, 'utf8'));

if (command === 'extract') {
  const { versions, written } = extractEditions(process.cwd(), need('out'));
  console.log(`${written} of ${versions} versions written to ${options.out}`);
} else if (command === 'days') {
  const days = new Map();
  for (const { day, use } of listEditions(need('in'))) days.set(day, { use, count: (days.get(day)?.count || 0) + 1 });
  for (const use of ['tuning', 'unseen', 'final', 'guard']) { const rows = [...days].filter(([, row]) => row.use === use); console.log(`${use}: ${rows.length} days, ${rows.reduce((sum, [, row]) => sum + row.count, 0)} editions\n  ${rows.map(([day, row]) => `${day} (${row.count})`).join(', ')}`); }
} else if (command === 'replay') {
  const { rankEdition } = await import('./rankings.mjs');
  const list = chooseEditions(need('in'), options);
  if (options.labels) {
    // Labelled editions are always replayed, so that every label can be scored.
    const { readLabels } = await import('./sheets.mjs');
    const labelled = new Set(readLabels(options.labels).flatMap(editionsOf));
    const chosen = new Set(list.map(row => row.id));
    list.push(...listEditions(options.in).filter(row => labelled.has(row.id) && !chosen.has(row.id) && (!options.use || options.use.split(',').includes(row.use))));
  }
  fs.mkdirSync(need('out'), { recursive: true });
  let failed = 0;
  const started = Date.now();
  for (const { id, file } of list) {
    try { fs.writeFileSync(path.join(options.out, `${id}.json`), JSON.stringify(await rankEdition(readEdition(file)))); } catch (error) { failed += 1; console.error(`${id}: ${error.message}`); }
  }
  console.log(`${list.length - failed} editions ranked, ${failed} failed, ${Math.round((Date.now() - started) / 1000)} s`);
} else if (command === 'sheet') {
  const { dateSheet, listSheet, pairSheet, writeSheet } = await import('./sheets.mjs');
  const ids = new Set(chooseEditions(need('run'), options).map(row => row.id));
  const files = [...resultsOf(options.run)].filter(([id]) => ids.has(id));
  const results = files.map(([, file]) => load(file));
  const settings = { count: Number(options.count) || undefined, seed: options.seed || 1 };
  if (what === 'lists') for (const result of results) writeSheet(need('out'), `lists-${muscatDay(Number(result.edition) * 1000)}-${result.edition}`, listSheet(result));
  else if (what === 'pairs' || what === 'dates') writeSheet(need('out'), options.name || what, (what === 'pairs' ? pairSheet : dateSheet)(results, settings));
  else { console.error('sheet lists, sheet pairs or sheet dates'); process.exit(2); }
  console.log(`${what} sheets from ${results.length} editions in ${options.out}`);
} else if (command === 'score') {
  const { readLabels } = await import('./sheets.mjs');
  const { scoreLabels, reportText } = await import('./score.mjs');
  const use = options.use;
  const sheets = readLabels(need('labels')).filter(sheet => !use || editionsOf(sheet).every(id => useOfDay(muscatDay(Number(id) * 1000)) === use));
  const files = resultsOf(need('run'));
  const needed = new Set(sheets.flatMap(editionsOf));
  const missing = [...needed].filter(id => !files.has(id));
  if (missing.length) console.error(`Not replayed, so not scored: ${missing.join(', ')}`);
  const outcome = scoreLabels(sheets, new Map([...needed].filter(id => files.has(id)).map(id => [id, load(files.get(id))])));
  const report = reportText(outcome, `Story ranking, ${use || 'all labelled'} days`);
  fs.mkdirSync(need('out'), { recursive: true });
  const name = use || 'all';
  fs.writeFileSync(path.join(options.out, `${name}.md`), report);
  const file = path.join(options.out, `${name}-failures.txt`);
  // Reading the failures of unseen days and then fixing them would make those days tuning days.
  const closed = sheets.flatMap(editionsOf).some(id => useOfDay(muscatDay(Number(id) * 1000)) !== 'tuning') && !options.failures;
  fs.rmSync(file, { force: true });
  if (!closed) fs.writeFileSync(file, outcome.failures.map(({ measure, day, edition, detail, trace }) => `[${measure}] ${day} ${edition} ${detail}\n${(trace || []).map(line => `    ${line}\n`).join('')}`).join(''));
  console.log(report);
  console.log(closed ? 'Failures are not written for unseen or final days. Add --failures for the final report only.' : `Every failure with its trace: ${file}`);
} else if (command === 'show') {
  const result = load(path.join(need('run'), `${need('edition')}.json`));
  const titles = new Map([...Object.entries(result.today.titles), ...result.stories.map(story => [story.id, story.title])]);
  for (const section of Object.keys(result.fresh.shown)) {
    console.log(`\n== ${section}, new`);
    for (const id of result.fresh.shown[section]) { const row = result.fresh.ranked[section].find(item => item.id === id); console.log(`${row.score}\t${row.level}\t${titles.get(id)}`); }
    console.log(`== ${section}, today`);
    for (const id of result.today.shown[section] || []) console.log(`\t\t${titles.get(id)}`);
  }
} else {
  console.error('Commands: extract, days, replay, sheet, score, show. See the top of this file.');
  process.exit(2);
}
