import assert from 'node:assert/strict';
import test from 'node:test';
import { judge, report, span, tellingLines, TITLE, watch } from './publishing_watch.mjs';

const REPO = 'owner/site', T0 = Date.parse('2026-12-22T17:46:00Z'), minute = 60_000;
const run = (minutes, conclusion, more = {}) => ({ id: minutes, event: 'workflow_run', head_repository: { full_name: REPO }, conclusion, created_at: new Date(T0 + (minutes - 1) * minute).toISOString(), updated_at: new Date(T0 + minutes * minute).toISOString(), html_url: `https://github.com/${REPO}/actions/runs/${minutes}`, head_sha: 'abcdef0123', head_commit: { message: 'data: refresh' }, ...more });
const at = minutes => T0 + minutes * minute;
function fake(runs, issues = []) {
  const done = [];
  return { done, issues: () => issues, runs: () => runs, reason: () => ({ step: 'Build', lines: ['NAME_NOT_ALLOWED:a.json'] }), open: issue => { done.push(['open', issue]); return 'link'; }, comment: (number, body) => done.push(['comment', number, body]), close: number => done.push(['close', number]) };
}
const look = (github, minutes) => watch({ github, repo: REPO, now: at(minutes), say: () => {} });
const own = { number: 7, user: { login: 'github-actions[bot]' }, body: '<!-- publishing-watch -->\nx', created_at: new Date(at(12)).toISOString() };

test('one failure waits, a second one is told, and it is told once', async () => {
  const one = fake([run(10, 'failure'), run(1, 'success')]); assert.equal(await look(one, 11), 'nothing'); assert.deepEqual(one.done, []);
  const two = fake([run(12, 'failure'), run(10, 'failure'), run(1, 'success')]); assert.equal(await look(two, 13), 'opened');
  assert.equal(two.done.length, 1); assert.equal(two.done[0][1].title, TITLE); assert.deepEqual(two.done[0][1].assignees, ['owner']); assert.match(two.done[0][1].body, /last updated on \*\*22 Dec, 21:47 Muscat\*\*/); assert.match(two.done[0][1].body, /Failed runs since then:\*\* 2/);
  const again = fake([run(14, 'failure'), run(12, 'failure'), run(10, 'failure'), run(1, 'success')], [own]); assert.equal(await look(again, 15), 'nothing'); assert.deepEqual(again.done, []);
});
test('a single failure with nothing after it is told after 40 minutes', async () => {
  const github = fake([run(10, 'timed_out'), run(1, 'success')]); assert.equal(await look(github, 49), 'nothing'); assert.equal(await look(github, 50), 'opened');
});
test('it closes its own issue when the site updates again, and leaves the issues of people alone', async () => {
  const back = fake([run(60, 'success'), run(12, 'failure'), run(10, 'failure')], [own]); assert.equal(await look(back, 61), 'closed'); assert.deepEqual(back.done.map(item => item[0]), ['comment', 'close']); assert.match(back.done[0][2], /open for 49 min/);
  const copy = fake([run(60, 'success')], [{ ...own, user: { login: 'somebody' } }]); assert.equal(await look(copy, 61), 'nothing'); assert.deepEqual(copy.done, []);
  const fresh = fake([run(70, 'failure'), run(60, 'success')], [own]); assert.equal(await look(fresh, 71), 'nothing', 'one new failure neither closes nor opens');
});
test('cancelled and skipped runs, pull requests and copies of the repository do not count', () => {
  const noise = [run(20, 'cancelled'), run(21, 'skipped'), run(22, 'failure', { event: 'pull_request' }), run(23, 'failure', { head_repository: { full_name: 'other/site' } }), run(24, 'success', { event: 'pull_request' })];
  assert.equal(judge([...noise, run(1, 'success')], at(90), REPO).state, 'working'); assert.equal(judge(noise, at(90), REPO).state, 'unknown');
  assert.equal(judge([...noise, run(12, 'failure'), run(10, 'failure')], at(90), REPO).state, 'stuck'); assert.match(report(judge([run(12, 'failure'), run(10, 'failure')], at(90), REPO)), /None of the last 100 runs/);
});
test('the reason is picked out of a long log, and nothing in it can mention a person or add markup', () => {
  const log = ['2026-12-22T23:22:25.1Z # fail 0', '2026-12-22T23:22:25.2Z   "status": "FAIL",', '2026-12-22T23:22:25.3Z         "UNREVIEWED_FINANCIAL_PUBLIC_ASSET:up_ahead/navi-mumbai.json"', '2026-12-22T23:22:25.3Z         "UNREVIEWED_FINANCIAL_PUBLIC_ASSET:up_ahead/navi-mumbai.json"', '2026-12-22T23:22:25.4Z ##[error]Process completed with exit code 1.'].join('\n');
  assert.deepEqual(tellingLines(log), ['"UNREVIEWED_FINANCIAL_PUBLIC_ASSET:up_ahead/navi-mumbai.json"']);
  assert.deepEqual(tellingLines('TypeError: ``` @someone <img src=x>'), ['TypeError: someone img src=x']);
  const text = report(judge([run(12, 'failure', { head_commit: { message: 'thanks @someone `x`\nmore' } }), run(10, 'failure', { head_commit: { message: 'thanks @someone `x`\nmore' } })], at(90), REPO)); assert.ok(!text.includes('@')); assert.match(text, /`thanks someone x`/);
});
test('spans read well', () => { assert.deepEqual([span(20_000), span(59 * minute), span(276 * minute)], ['1 min', '59 min', '4 h 36 min']); });
