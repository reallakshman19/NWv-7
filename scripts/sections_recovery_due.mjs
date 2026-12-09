import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { classifySectionsSnapshotAuthority, isAuthorityStoryUsable } from '../src/adapters/sectionsSnapshotAuthority.js';

export const CATCHUP_AFTER_MS = 4 * 60 * 60 * 1000;
export const RECENT_COLLECTOR_GRACE_MS = 2 * 60 * 60 * 1000;

// Initiating a collection is separate from validating, publishing and serving it.
// The existing 12-hour reader limit and producer checks are unchanged.
export function sectionsRecoveryDecision(snapshot, { event, nowMs = Date.now() } = {}) {
  if (event === 'workflow_dispatch') return { collect: true, reason: 'manual' };
  if (event !== 'schedule' && event !== 'workflow_run') {
    return { collect: false, reason: 'unsupported_event' };
  }

  const health = classifySectionsSnapshotAuthority(snapshot, nowMs);
  if (!health.valid) return { collect: true, reason: health.reason };
  if (typeof snapshot.contentHash !== 'string' || !snapshot.contentHash.trim()) {
    return { collect: true, reason: 'missing_content_hash' };
  }
  for (const section of ['topStories', 'world']) {
    const lane = snapshot.sectionPublication?.[section];
    if (lane && lane.status !== 'fresh') return { collect: true, reason: 'retained_core_section:' + section };
    if (!Array.isArray(snapshot.sections[section]) ||
        !snapshot.sections[section].some(story => isAuthorityStoryUsable(story, section, nowMs))) {
      return { collect: true, reason: 'missing_core_section:' + section };
    }
  }

  const ageMs = nowMs - Number(snapshot.fetchedAt);
  const afterMs = event === 'schedule' ? RECENT_COLLECTOR_GRACE_MS : CATCHUP_AFTER_MS;
  return ageMs >= afterMs
    ? { collect: true, reason: event === 'schedule' ? 'scheduled' : 'overdue' }
    : { collect: false, reason: 'recent_usable_snapshot' };
}

export function readSectionsSnapshot(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const snapshot = readSectionsSnapshot(process.argv[2] ?? 'public/newsdata/sections_latest.json');
  const decision = sectionsRecoveryDecision(snapshot, { event: process.env.GITHUB_EVENT_NAME });
  console.log('Sections recovery: ' + decision.reason + '; collect=' + decision.collect);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, 'collect=' + decision.collect + '\n');
  }
}
