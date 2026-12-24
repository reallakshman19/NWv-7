// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inspectPublicText } from '../../scripts/public_release_identity.mjs';
import { runTopicSearch } from '../../scripts/search_topics.mjs';
import { LIST_PATH, RESULTS_PATH } from './topicStore.js';

const NOW = Date.parse('2026-12-23T10:00:00Z');
const MINUTE = 60_000;
let root;
let url;
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=Owner', '-c', 'user.email=owner@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: join(root, dir), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const show = path => git('common.git', 'show', `main:${path}`);
const results = () => JSON.parse(show(RESULTS_PATH));
const commits = () => Number(git('common.git', 'rev-list', '--count', 'main'));

/** The owner changing the list on GitHub. */
function editList(text) {
  rmSync(join(root, 'edit'), { recursive: true, force: true });
  git('.', 'clone', '-q', url, 'edit');
  writeFileSync(join(root, 'edit', LIST_PATH), text);
  git('edit', 'commit', '-q', '-am', 'Edit the list');
  git('edit', 'push', '-q');
}

const item = (title, hoursAgo, id) => `<item><title>${title} - Desk</title><link>https://news.google.com/rss/articles/${id}</link><pubDate>${new Date(NOW - hoursAgo * 60 * MINUTE).toUTCString()}</pubDate><source url="https://x.example">Desk</source></item>`;
/** Google News: one report for each search, named after its words. */
const google = (extra = () => '') => vi.fn(async address => {
  const query = new URL(address).searchParams.get('q');
  const words = query.replace(/ when:.*/, '');
  const today = query.includes('when:1d');
  return new Response(`<rss><channel>${item(`${words} ${today ? 'today' : 'earlier'}`, today ? 2 : 70, encodeURIComponent(`${words}${today}`))}${extra(words)}</channel></rss>`);
});
const run = (fetcher, minutes = 0) => runTopicSearch({ url, fetcher, clock: () => NOW + minutes * MINUTE, pause: 0 });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'store-test-'));
  git('.', 'init', '-q', '--bare', '-b', 'main', 'common.git');
  url = `file://${join(root, 'common.git')}`;
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the scheduled topic search', () => {
  it('starts an empty repository with the starter topics, then waits until a search is due', async () => {
    const fetcher = google();
    expect(await run(fetcher)).toEqual({ listed: 4, searched: 4, failed: 0, saved: true });
    expect(show(LIST_PATH)).toContain('\nCricket OR கிரிக்கெட்\n');
    expect(results().topics.map(row => row.reports.length)).toEqual([2, 2, 2, 2]);
    expect(await run(fetcher, 10)).toMatchObject({ searched: 0, saved: false });
    expect([commits(), fetcher.mock.calls.length]).toEqual([1, 8]);
    expect(await run(fetcher, 30)).toMatchObject({ searched: 4, saved: true });
    expect(commits()).toBe(2);
  });
  it('asks for today and the week apart, in an edition Google offers', async () => {
    const fetcher = google();
    await run(fetcher);
    const asked = fetcher.mock.calls.map(([address]) => new URL(address)).filter(address => address.searchParams.get('q').startsWith('Muscat'));
    expect(asked.map(address => address.searchParams.get('q').split('when:')[1])).toEqual(['1d', '7d']);
    expect(new Set(asked.map(address => `${address.host} ${address.searchParams.get('ceid')}`))).toEqual(new Set(['news.google.com US:en']));
  });
  it('keeps earlier results when a search is refused, without costing the other topics', async () => {
    await run(google());
    const working = google();
    const refusing = vi.fn(async address => (decodeURIComponent(address).includes('Cricket') ? new Response('busy', { status: 503 }) : working(address)));
    expect(await run(refusing, 60)).toEqual({ listed: 4, searched: 3, failed: 1, saved: true });
    const cricket = results().topics.find(row => row.search.startsWith('Cricket'));
    expect(cricket).toMatchObject({ checkedAt: NOW, reports: [{ title: 'Cricket OR கிரிக்கெட் today' }, {}] });
    expect(results().topics.filter(row => row.checkedAt > NOW)).toHaveLength(3);
    expect(await run(vi.fn(async () => { throw new Error('offline'); }), 120)).toMatchObject({ searched: 0, failed: 4, saved: false });
  });
  it('takes in a change the owner makes during a search, and never overwrites the list', async () => {
    await run(google());
    const plain = google();
    let edited = false;
    const fetcher = vi.fn(async address => {
      if (!edited) { edited = true; editList('Cricket OR கிரிக்கெட்\nChess\n'); }
      return plain(address);
    });
    expect(await run(fetcher, 60)).toMatchObject({ listed: 2, saved: true });
    expect(show(LIST_PATH)).toBe('Cricket OR கிரிக்கெட்\nChess\n');
    expect(results().topics.map(row => row.search)).toEqual(['Cricket OR கிரிக்கெட்', 'Chess']);
    expect(git('common.git', 'log', '--format=%s', 'main').trim().split('\n')).toEqual(['Update', 'Edit the list', 'Update']);
    editList('# nothing for now\n');
    expect(await run(fetcher, 61)).toMatchObject({ listed: 0, saved: true });
    expect(results().topics).toEqual([]);
  });
  it('follows only jobs that exist and run on a schedule', () => {
    // A renamed job, or one without a schedule, would stop the clock unnoticed.
    const folder = new URL('../../.github/workflows/', import.meta.url);
    const timed = readdirSync(folder).map(file => readFileSync(new URL(file, folder), 'utf8'))
      .filter(text => /^ {4}- cron:/m.test(text)).map(text => /^name: (.+)$/m.exec(text)[1].trim());
    const list = /workflow_run:\n {4}workflows:\n((?: {6}- .+\n)+)/.exec(readFileSync(new URL('topic_search.yml', folder), 'utf8'))[1];
    const followed = list.trim().split('\n').map(line => line.replace(/^\s*- /, ''));
    expect(followed).toHaveLength(9);
    expect(followed.filter(name => !timed.includes(name) || name === 'Topic Search')).toEqual([]);
  });
  it('leaves no trace of this project, even when a headline names it', async () => {
    await run(google(words => item(`${words} seen on NWv-7`, 3, `trace-${words.length}`)));
    const everything = [git('common.git', 'log', '--format=%an %ae %cn %ce %B', 'main'), git('common.git', 'ls-tree', '-r', '--name-only', 'main'), show(LIST_PATH), show(RESULTS_PATH)].join('\n');
    expect(inspectPublicText(everything)).toMatchObject({ identity: false, credential: false });
    expect(results().topics[0].reports).toHaveLength(2);
    expect(git('common.git', 'ls-tree', '-r', '--name-only', 'main').trim().split('\n')).toEqual([LIST_PATH, RESULTS_PATH]);
    expect(git('common.git', 'log', '--format=%an|%cn|%B', 'main').trim()).toBe('common|common|Update');
  });
  it('fails without showing the key when the repository cannot be reached', async () => {
    const failure = await runTopicSearch({ url: `file://${join(root, 'missing.git')}`, key: 'secret-key-value', fetcher: google(), pause: 0 }).catch(error => error);
    expect(failure).toBeInstanceOf(Error);
    expect(`${failure.message}${failure.stderr}${failure.stack}`).not.toContain('secret-key-value');
  });
});
