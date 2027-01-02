// Saved editions: reading them from git history, from a folder, and splitting them by day.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const FILE = 'public/newsdata/sections_latest.json';
const blocks = JSON.parse(fs.readFileSync(new URL('./days.json', import.meta.url), 'utf8'));

export const muscatDay = ms => new Date(ms + 4 * 3_600_000).toISOString().slice(0, 10);
/** tuning, unseen, final or guard. Days after the last block are new: unseen. */
export function useOfDay(day) {
  for (const use of ['tuning', 'unseen', 'final']) if (blocks[use].some(([from, to]) => day >= from && day <= to)) return use;
  return day > blocks.tuning.at(-1)[1] ? 'unseen' : 'guard';
}

/** Writes every version of the published file in git history to `<dir>/<unix seconds>.json`. */
export function extractEditions(repo, dir) {
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') throw new Error('This clone is shallow. Run: git fetch --unshallow origin main');
  const ref = spawnSync('git', ['-C', repo, 'rev-parse', '--verify', '-q', 'origin/main']).status === 0 ? 'origin/main' : 'HEAD';
  let time = 0;
  const versions = [];
  for (const line of git('log', ref, '--raw', '--no-abbrev', '--no-renames', '--format=C %ct', '--', FILE).split('\n')) {
    if (line.startsWith('C ')) time = Number(line.slice(2));
    else if (line.startsWith(':') && !/^0+$/.test(line.split(' ')[3])) versions.push({ time, blob: line.split(' ')[3] });
  }
  fs.mkdirSync(dir, { recursive: true });
  // A partial clone has no file contents yet: fetch them together, not one by one.
  if (spawnSync('git', ['-C', repo, 'config', '--get', 'remote.origin.partialclonefilter']).status === 0) {
    spawnSync('git', ['-C', repo, '-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '-q', 'origin', '--no-tags', '--no-write-fetch-head', '--filter=blob:none', '--stdin'], { input: versions.map(row => row.blob).join('\n') });
  }
  const { stdout } = spawnSync('git', ['-C', repo, 'cat-file', '--batch'], { input: `${versions.map(row => row.blob).join('\n')}\n`, maxBuffer: 1 << 30 });
  let at = 0;
  let written = 0;
  for (const { time: seconds } of versions) {
    const line = stdout.indexOf(10, at);
    const size = Number(stdout.subarray(at, line).toString().split(' ')[2]);
    const body = stdout.subarray(line + 1, line + 1 + size);
    at = line + size + 2;
    try { JSON.parse(body); } catch { continue; }
    fs.writeFileSync(path.join(dir, `${seconds}.json`), body);
    written += 1;
  }
  return { versions: versions.length, written };
}

export function readEdition(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const fetched = typeof data.fetchedAt === 'number' ? data.fetchedAt : Date.parse(data.fetchedAt);
  return { id: path.basename(file, '.json'), now: fetched + 60_000, sections: data.sections || {}, body: JSON.stringify(data) };
}

/** { id, file, day, use } of every edition in a folder, oldest first. */
export function listEditions(dir) {
  return fs.readdirSync(dir).filter(name => /^\d+\.json$/.test(name)).sort().map(name => {
    const day = muscatDay(Number(name.slice(0, -5)) * 1000);
    return { id: name.slice(0, -5), file: path.join(dir, name), day, use: useOfDay(day) };
  });
}

/** --use tuning,unseen  --days 2026-06-02,2026-06-03  --editions id,id  --per-day 1 (spread over the day) */
export function chooseEditions(dir, { use, days, editions, 'per-day': perDay } = {}) {
  let list = listEditions(dir);
  if (use) list = list.filter(row => use.split(',').includes(row.use));
  if (days) list = list.filter(row => days.split(',').includes(row.day));
  if (editions) list = list.filter(row => editions.split(',').includes(row.id));
  if (!perDay) return list;
  const byDay = new Map();
  for (const row of list) byDay.set(row.day, [...(byDay.get(row.day) || []), row]);
  return [...byDay.values()].flatMap(rows => {
    const count = Math.min(Number(perDay), rows.length);
    return Array.from({ length: count }, (_, at) => rows[Math.floor((at + 0.5) * rows.length / count)]);
  });
}
