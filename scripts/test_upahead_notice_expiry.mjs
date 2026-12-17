import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isUpAheadItemActive, scheduledNoticeDayCutoff, upAheadExpiryMs } from '../src/services/upAheadLifecycle.js';

const fixture = JSON.parse(readFileSync(new URL('../benchmarks/upahead/notice-expiry/published-dec17.json', import.meta.url)));
const [stale, , current, , safety] = fixture.rows;
assert.deepEqual(fixture.rows.filter(row => isUpAheadItemActive(row, fixture.asOf)).map(row => row.id),
  fixture.expectedActiveAtSnapshot);
const cutoff = Date.parse('2026-12-18T00:00:00+05:30');
assert.equal(scheduledNoticeDayCutoff(current), cutoff);
const expiresLater = { ...current, expiryAt: cutoff + 3_600_000 };
assert.equal(isUpAheadItemActive(expiresLater, cutoff - 1), true);
assert.equal(isUpAheadItemActive(expiresLater, cutoff), false);
assert.equal(upAheadExpiryMs(safety), safety.expiryAt);
assert.equal(isUpAheadItemActive({
  ...stale, id: 'new-rss-id', publishedAt: fixture.asOf, expiryAt: fixture.asOf + 36 * 3_600_000,
}, fixture.asOf), false);
const earlier = Date.parse('2026-12-17T15:00:00+05:30');
assert.equal(upAheadExpiryMs({ ...current, expiryAt: earlier }), earlier);
assert.equal(upAheadExpiryMs({ ...current, eventEndAt: earlier }), earlier);
for (const overrides of [
  { sourceUrl: 'https://www.livechennai.com.example.org' },
  { source: 'Another Publisher' },
  { city: 'Muscat' },
  { category: 'weather_alerts' },
  { title: 'Power Shutdown Areas in Chennai - Thursday (31.11.2026)' },
  { title: 'Power Shutdown Areas in Chennai - Monday (03.12.2026)' },
  { title: 'Power Shutdown Areas in Chennai - Thursday (03.12.2026) to (17.12.2026)' },
  { title: 'Power Shutdown Areas in Chennai - Thursday (03.12.2026) rescheduled' },
]) {
  const row = { ...stale, ...overrides };
  assert.equal(scheduledNoticeDayCutoff(row), 0);
  assert.equal(upAheadExpiryMs(row), row.expiryAt);
}
console.log('UpAhead scheduled notice expiry: archived positives, boundary, clock and negative controls passed');
