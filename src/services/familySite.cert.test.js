// @vitest-environment node
/** The family site: only a clean build gets out, as one commit that carries no name but the store's own. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { reportFailure } from '../../scripts/public_store.mjs';
import { publishSite } from '../../scripts/publish_family_site.mjs';
import { DESKTOP_FILE, DESKTOP_LABEL, FAMILY_SITE } from '../config/publicStore.js';
import { SHARED_PATH } from '../market-s/data/shared.js';

let root;
let url;
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=Owner', '-c', 'user.email=owner@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: join(root, dir), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const files = () => git('store.git', 'ls-tree', '-r', '--name-only', 'site').trim().split('\n');
const show = (path, branch = 'site') => git('store.git', 'show', `${branch}:${path}`);
function build(news = 'one') {
  const site = mkdtempSync(join(root, 'dist-'));
  mkdirSync(join(site, 'newsdata')); mkdirSync(join(site, '_folder'));
  writeFileSync(join(site, 'index.html'), '<!doctype html><title>App</title>'); writeFileSync(join(site, 'newsdata', 'a.json'), JSON.stringify({ news })); writeFileSync(join(site, '_folder', 'x.js'), 'export default 1'); writeFileSync(join(site, 'notes.md'), 'left out');
  return site;
}
function download(body = 'zip one', sha256 = createHash('sha256').update(body).digest('hex')) {
  const folder = mkdtempSync(join(root, 'desktop-'));
  writeFileSync(join(folder, DESKTOP_FILE), body); writeFileSync(join(folder, DESKTOP_LABEL), JSON.stringify({ id: '0123456789abcdef', sha256 }));
  return folder;
}
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'family-test-')); git('.', 'init', '-q', '--bare', '-b', 'main', 'store.git'); url = `file://${join(root, 'store.git')}`; });
afterEach(() => { rmSync(root, { recursive: true, force: true }); process.exitCode = undefined; });

describe('the family site', () => {
  it('publishes the build and the download as one commit, and starts the shared lists once', async () => {
    expect(await publishSite({ url, site: build(), desktop: download() })).toEqual({ site: 'published', shared: 'started' });
    expect(files()).toEqual(['.nojekyll', '_folder/x.js', 'index.html', DESKTOP_LABEL, DESKTOP_FILE, 'newsdata/a.json']);
    expect(show(SHARED_PATH, 'main')).toContain('# [Stocks: Large companies]');
    expect(git('store.git', 'log', '--format=%an %ae %cn %ce %s', 'site', 'main').trim().split('\n')).toEqual(Array(2).fill('common common@localhost common common@localhost Update'));
    expect(await publishSite({ url, site: build('two') })).toEqual({ site: 'published', shared: 'kept' });
    expect([show('newsdata/a.json'), show(DESKTOP_FILE), git('store.git', 'rev-list', '--count', 'site').trim(), git('store.git', 'rev-list', '--count', 'main').trim()]).toEqual(['{"news":"two"}', 'zip one', '1', '1']);
    expect(await publishSite({ url, site: build('two') })).toEqual({ site: 'unchanged', shared: 'kept' });
    await publishSite({ url, site: build('two'), desktop: download('zip two') });
    expect(show(DESKTOP_FILE)).toBe('zip two');
  });
  it('keeps the owner\'s own lists', async () => {
    await publishSite({ url, site: build() });
    git('.', 'clone', '-q', url, 'edit'); writeFileSync(join(root, 'edit', SHARED_PATH), '[Stocks: Mine]\nINFY\n'); git('edit', 'commit', '-q', '-am', 'Lists'); git('edit', 'push', '-q');
    expect(await publishSite({ url, site: build('two') })).toMatchObject({ shared: 'kept' });
    expect(show(SHARED_PATH, 'main')).toBe('[Stocks: Mine]\nINFY\n');
  });
  // Joined here, so this file does not hold the names either.
  const names = [['reallakshman', '19'], ['REALLAKSHMAN ', '19'], ['NWv', '-7'], ['nwv', '%2D7'], ['reallaksh', '19@example.com']].map(parts => parts.join(''));
  it.each(names)('publishes nothing when a file has a private name (%#)', async name => {
    const site = build(); writeFileSync(join(site, 'newsdata', 'b.json'), JSON.stringify({ from: name }));
    await expect(publishSite({ url, site })).rejects.toThrow(/Private identity in newsdata\/b\.json/);
    expect(git('store.git', 'branch', '--list').trim()).toBe('');
  });
  it('publishes nothing with a private file name, a key, a source revision or an unchecked download', async () => {
    const cases = [[names[2] + '.json', '{}'], ['b.json', 'ghp_' + 'a'.repeat(36)], [DESKTOP_FILE, 'zip']];
    for (const [name, text] of cases) { const site = build(); writeFileSync(join(site, name), text); await expect(publishSite({ url, site })).rejects.toThrow(); }
    const revision = 'c'.repeat(40), before = process.env.COMMIT_REF; process.env.COMMIT_REF = revision;
    try { const site = build(); writeFileSync(join(site, 'b.json'), revision); await expect(publishSite({ url, site })).rejects.toThrow(/Source revision/); } finally { if (before === undefined) delete process.env.COMMIT_REF; else process.env.COMMIT_REF = before; }
    await expect(publishSite({ url, site: build(), desktop: download('zip', 'other') })).rejects.toThrow(/does not match/);
    expect(git('store.git', 'branch', '--list').trim()).toBe('');
  });
  it('lets new data wait ten minutes, but not a change of the app or a new download', async () => {
    await publishSite({ url, site: build() });
    expect(await publishSite({ url, site: build('two'), event: 'workflow_run' })).toEqual({ site: 'waits', shared: 'kept' });
    expect(await publishSite({ url, site: build('two'), event: 'schedule', clock: () => Date.now() + 11 * 60_000 })).toMatchObject({ site: 'published' });
    expect(await publishSite({ url, site: build('three') })).toMatchObject({ site: 'published' });
    expect(await publishSite({ url, site: build('four'), event: 'workflow_run', desktop: download() })).toMatchObject({ site: 'published' });
  });
  it('is one address, and an expired key fails only a run that someone started', () => {
    expect(FAMILY_SITE).toMatch(/^https:\/\/[\w-]+\.github\.io\/common\/$/);
    const quiet = ['workflow_run', 'schedule'];
    reportFailure('x', new Error('no'), { event: 'schedule', quiet }); expect(process.exitCode).toBe(undefined);
    reportFailure('x', new Error('no'), { event: 'push', quiet }); expect(process.exitCode).toBe(1);
    expect(readFileSync('.github/workflows/pages-web-deploy.yml', 'utf8')).toMatch(/node scripts\/publish_family_site\.mjs site desktop/);
  });
});
