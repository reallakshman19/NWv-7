import { MARKET_R21_STORAGE_KEYS } from './storagePolicy.js';

export const WORKSPACE_ROOT_KEY = MARKET_R21_STORAGE_KEYS.portfolio;
export const WORKSPACE_LOCK = 'market-local:' + WORKSPACE_ROOT_KEY;
export const ARCHIVE_CHANGE_KEY = 'nw-market-source-archive-change';
export const WORKSPACE_STAGE_KEY = WORKSPACE_ROOT_KEY + '.restore';
export const ACCOUNT_STAGE_KEY = WORKSPACE_ROOT_KEY + '.account-restore';
export const WORKSPACE_WRITE_KEY = WORKSPACE_ROOT_KEY + '.data-write';
export const EVENT_DB = 'nw-market-portfolio-events';
export const EOD_DB = 'nw-market-eod-sessions';
export const NAV_DB = 'nw-market-amfi-local-nav';

export function scopedDatabase(name, generation = null) {
  if (generation === null) return name;
  if (!/^restore-[a-f0-9-]{36}$/.test(generation)) throw new Error('Unreadable local workspace generation');
  return name + ':' + generation;
}

export function readWorkspaceRoot(raw = globalThis.localStorage?.getItem(WORKSPACE_ROOT_KEY)) {
  if (!raw) return null;
  const root = JSON.parse(raw);
  if (![1, 2].includes(root?.version) || !Array.isArray(root.portfolios) || root.version===2&&!root.archiveGeneration) throw new Error('Unreadable saved portfolio workspace');
  scopedDatabase(EVENT_DB, root.archiveGeneration ?? null);
  return root;
}

export function workspaceGeneration() {
  return readWorkspaceRoot()?.archiveGeneration ?? null;
}

// Full backup operations must coordinate both account and source writes.
// Normal workflows retain their existing behavior on older browsers.
export function withWorkspaceLock(task) {
  if (!globalThis.navigator?.locks?.request) throw new Error('Atomic workspace backup and restore require browser Web Locks');
  return navigator.locks.request(WORKSPACE_LOCK, { mode: 'exclusive' }, task);
}

export function markWorkspaceWrite() {
  globalThis.localStorage?.setItem(WORKSPACE_WRITE_KEY, crypto.randomUUID());
}
