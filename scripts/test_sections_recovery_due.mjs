import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { AUTHORITY_MAX_AGE_MS } from '../src/adapters/sectionsSnapshotAuthority.js';
import { CATCHUP_AFTER_MS, RECENT_COLLECTOR_GRACE_MS, readSectionsSnapshot, sectionsRecoveryDecision } from './sections_recovery_due.mjs';

const HOUR = 3_600_000;
const nowMs = Date.parse('2026-12-08T02:27:00Z');
const report = (hours = 1) => ({ title: 'Publisher dated report', url: 'https://example.com/report', publishedAt: nowMs - hours * HOUR, publishedAtSource: 'published_parsed' });
const snapshot = (age = HOUR) => ({
  schemaVersion: 2, contentHash: 'published-content-hash',
  fetchedAt: nowMs - age, sections: { topStories: [report()], world: [report()], india: [report()] },
});
const decision = (value, event = 'workflow_run') => sectionsRecoveryDecision(value, { event, nowMs });

test('catch-up is due before the unchanged reader deadline, including the missed Dec 7 slot', () => {
  assert.equal(AUTHORITY_MAX_AGE_MS, 12 * HOUR);
  assert.ok(CATCHUP_AFTER_MS < AUTHORITY_MAX_AGE_MS);
  assert.equal(decision(snapshot(CATCHUP_AFTER_MS - 1)).collect, false);
  assert.deepEqual(decision(snapshot(CATCHUP_AFTER_MS)), { collect: true, reason: 'overdue' });
  const previousPublication = Date.parse('2026-12-07T13:18:00Z');
  assert.equal(decision(snapshot(nowMs - previousPublication)).reason, 'snapshot_stale');
  const alternateWake = Date.parse('2026-12-07T23:04:30Z');
  const data = snapshot();
  data.fetchedAt = previousPublication;
  data.sections.topStories[0].publishedAt = previousPublication;
  data.sections.world[0].publishedAt = previousPublication;
  data.sections.india[0].publishedAt = previousPublication;
  assert.equal(sectionsRecoveryDecision(data, { event: 'workflow_run', nowMs: alternateWake }).reason, 'overdue');
});

test('queued primary or catch-up wakes rechecking the new snapshot both skip', () => {
  const updated = snapshot(60_000);
  assert.equal(decision(updated).collect, false);
  assert.equal(decision(updated, 'schedule').collect, false);
  assert.equal(decision(snapshot(RECENT_COLLECTOR_GRACE_MS - 1), 'schedule').collect, false);
  assert.equal(decision(snapshot(3 * HOUR), 'schedule').collect, true);
  assert.equal(decision(updated, 'workflow_dispatch').collect, true);
});

test('missing, malformed, future and empty snapshots cannot suppress catch-up', () => {
  assert.equal(decision(null).collect, true);
  assert.equal(decision({ ...snapshot(), fetchedAt: nowMs + HOUR }).reason, 'snapshot_future_timestamp');
  assert.equal(decision({ ...snapshot(), contentHash: '' }).reason, 'missing_content_hash');
  assert.equal(decision({ ...snapshot(), sections: {} }).reason, 'snapshot_content_unusable');
  const missingWorld = snapshot();
  missingWorld.sections.world = [];
  assert.equal(decision(missingWorld).reason, 'missing_core_section:world');
  const staleTop = snapshot();
  staleTop.sections.topStories = [report(13)];
  assert.equal(decision(staleTop).reason, 'missing_core_section:topStories');
});

test('non-production events never collect, even against unusable data', () => {
  for (const event of ['pull_request', 'push', 'repository_dispatch', 'workflow_call']) {
    assert.equal(decision(null, event).collect, false);
  }
});

test('CLI writes exact job output and recovers from malformed file without rewriting it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sections-due-'));
  try {
    const file = join(dir, 'snapshot.json');
    const output = join(dir, 'result');
    writeFileSync(file, '{');
    assert.equal(readSectionsSnapshot(file), null);
    const run = spawnSync(process.execPath, ['scripts/sections_recovery_due.mjs', file], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_EVENT_NAME: 'workflow_run', GITHUB_OUTPUT: output },
    });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(readFileSync(output, 'utf8'), 'collect=true\n');
    assert.equal(readFileSync(file, 'utf8'), '{');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const workflow = name => readFileSync(new URL('../.github/workflows/' + name, import.meta.url), 'utf8');
test('write job uses trusted default-branch wakes only, after locking and without running upstream code', () => {
  const wf = workflow('sections_snapshot_recovery.yml');
  assert.match(wf, /cancel-in-progress: false/);
  assert.match(wf, /workflow_run\.conclusion == 'success'/);
  assert.match(wf, /workflow_run\.head_repository\.full_name == github\.repository/);
  assert.match(wf, /workflow_run\.head_branch == 'main'/);
  assert.match(wf, /workflow_run\.event == 'schedule'/);
  assert.match(wf, /if: github\.event_name == 'pull_request'/);
  const refresh = wf.split('\n  refresh:')[1];
  assert.match(refresh, /needs: certify\s+if: >-[\s\S]+needs\.certify\.result == 'skipped'[\s\S]+github\.ref == 'refs\/heads\/main'/);
  assert.match(refresh, /workflow_run\.conclusion == 'success'[\s\S]+workflow_run\.head_repository\.full_name == github\.repository[\s\S]+workflow_run\.head_branch == 'main'[\s\S]+workflow_run\.event == 'schedule'/);
  assert.doesNotMatch(wf, /workflow_run\.head_sha|actions: write|download-artifact[\s\S]*workflow_run\.id/);
  assert.match(wf, /ref: main[\s\S]+steps\.due\.outputs\.collect == 'true'[\s\S]+check_sections_recovery_gate\.py[\s\S]+sections_latest\.json[\s\S]+bash scripts\/publish_data_commit\.sh/);
  assert.doesNotMatch(wf.split('  workflow_run:')[1].split('  schedule:')[0], /Sections Snapshot Recovery|Deploy web app to GitHub Pages|Netlify data publication/);
});

test('only Sections nested completion reaches Pages and Netlify hooks require the actual data-write receipt', () => {
  const pages = workflow('pages-web-deploy.yml');
  assert.match(pages, /workflow_run\.name == 'Sections Snapshot Recovery'\s+&&\s+github\.event\.workflow_run\.event == 'workflow_run'/);
  assert.match(pages, /pages_data_release\.mjs needs "\$url" "\$input"/);
  const netlify = workflow('deploy.yml');
  assert.match(netlify, /workflow_run\.conclusion == 'success'/);
  assert.match(netlify, /workflow_run\.head_repository\.full_name == github\.repository/);
  assert.match(netlify, /workflow_run\.head_branch == 'main'/);
  assert.match(netlify, /\["schedule","workflow_dispatch"\]/);
  assert.match(netlify, /workflow_run\.name == 'Sections Snapshot Recovery'\s+&&\s+github\.event\.workflow_run\.event == 'workflow_run'/);
  assert.match(netlify, /Section[s]-Recovery-Run: \$RECOVERY_RUN_ID/);
  assert.match(netlify, /steps\.sections\.outputs\.published == 'true'/);
  assert.match(netlify, /needs\.refresh\.outputs\.sections_published == 'true'/);
});
