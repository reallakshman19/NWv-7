import { createHash } from 'node:crypto';

export const VOLATILE_INPUT_KEYS = Object.freeze([
  '_candidateSeenAt',
  'durationMs',
  'fetchDurationMs',
  'fetchedAt',
  'fetched_at',
  'fetchTime',
  'fetchTimestamp',
  'requestId',
  'runAt',
  'sectionFetchDurationMs',
  'snapshotElapsedMs',
  'traceId',
]);

import {canonicalizeJson,stableJson} from '../../src/utils/canonicalJsonCore.js';
export {canonicalizeJson,stableJson};

export function sha256Text(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export function digestCanonicalJson(value, options = {}) {
  return sha256Text(stableJson(value, options));
}

function normalizeStoryRows(rows = []) {
  return canonicalizeJson(Array.isArray(rows) ? rows : [], {
    omitKeys: VOLATILE_INPUT_KEYS,
    sortArrays: true,
  });
}

function normalizeSectionItems(sectionItems = {}) {
  if (Array.isArray(sectionItems)) return { __all: normalizeStoryRows(sectionItems) };
  return Object.keys(sectionItems || {}).sort().reduce((result, section) => ({
    ...result,
    [section]: normalizeStoryRows(sectionItems[section]),
  }), {});
}

export function buildRankingInputDigestValue(inputBundle = {}) {
  return {
    sectionItems: normalizeSectionItems(inputBundle.sectionItems),
    topFeedItems: normalizeStoryRows(inputBundle.topFeedItems),
  };
}

export function getRankingInputDigest(inputBundle = {}) {
  return digestCanonicalJson(buildRankingInputDigestValue(inputBundle));
}
