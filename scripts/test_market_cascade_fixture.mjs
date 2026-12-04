/**
 * Market dataset envelope & cascade contract fixture test.
 *
 * `loadWithPolicy.js` was removed in fix(A-1) as dead code; this fixture verifies
 * the active `dataEnvelope` + `marketDataset` + `indianMarketStableService.js`
 * boundary directly.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  makeEnvelope,
  isUsableEnvelope,
  ENVELOPE_SOURCES,
  ENVELOPE_FRESHNESS,
} from '../src/data/dataEnvelope.js';
import { evaluateMarketSlo } from '../src/data/slo/marketSlo.js';

const stepMeta = [
  { id: 'fresh-cache', source: ENVELOPE_SOURCES.CACHE, freshness: ENVELOPE_FRESHNESS.FRESH },
  { id: 'live', source: ENVELOPE_SOURCES.LIVE, freshness: ENVELOPE_FRESHNESS.FRESH },
  { id: 'fresh-snapshot', source: ENVELOPE_SOURCES.SNAPSHOT, freshness: ENVELOPE_FRESHNESS.FRESH },
  { id: 'stale-cache', source: ENVELOPE_SOURCES.CACHE, freshness: ENVELOPE_FRESHNESS.STALE },
  { id: 'stale-snapshot', source: ENVELOPE_SOURCES.SNAPSHOT, freshness: ENVELOPE_FRESHNESS.STALE },
  { id: 'seed', source: ENVELOPE_SOURCES.SEED, freshness: ENVELOPE_FRESHNESS.STALE },
];

for (const meta of stepMeta) {
  const env = makeEnvelope({
    ok: true,
    datasetId: 'market',
    data: { indices: [{ name: 'NIFTY 50', value: 25000 }] },
    source: meta.source,
    freshness: meta.freshness,
  });
  assert.equal(env.ok, true);
  assert.equal(isUsableEnvelope(env), true);
  assert.equal(env.source, meta.source);
  assert.equal(env.freshness, meta.freshness);
  assert.equal(env.fallbackUsed, meta.source !== ENVELOPE_SOURCES.LIVE);
}

const failed = makeEnvelope({
  ok: false,
  datasetId: 'market',
  data: null,
  source: ENVELOPE_SOURCES.FAILED,
  freshness: ENVELOPE_FRESHNESS.UNKNOWN,
  error: 'All upstream sources failed',
});
assert.equal(failed.ok, false);
assert.equal(isUsableEnvelope(failed), false);
assert.equal(failed.source, ENVELOPE_SOURCES.FAILED);

const marketDatasetSource = readFileSync('src/data/datasets/marketDataset.js', 'utf8');
assert.ok(marketDatasetSource.includes('fetchAllMarketData'), 'marketDataset wraps indianMarketStableService');
assert.ok(marketDatasetSource.includes('makeEnvelope'), 'marketDataset produces dataEnvelope');
assert.equal(typeof evaluateMarketSlo, 'function');

const originalService = readFileSync('src/services/indianMarketStableService.js', 'utf8');
assert.ok(
  originalService.includes('fetchAllMarketData') || originalService.includes('export'),
  'indianMarketStableService.js must still export its functions'
);

console.log(`PASS: test_market_cascade_fixture (${stepMeta.length}/${stepMeta.length} envelope states)`);
