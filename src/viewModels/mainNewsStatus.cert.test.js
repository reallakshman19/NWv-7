import { describe, expect, it } from 'vitest';
import { getMainNewsStatus } from './mainNewsStatus.js';
import { SECTION_SNAPSHOT_MAX_AGE_MS } from '../adapters/sectionsSnapshotFetcher.js';
import { getBannerMessage } from '../components/data-state/DataStateBanner.internals.js';
import { getSourceLabel } from '../components/data-state/DataSourceBadge.internals.js';
import { getWarningCount, getWarningMessages } from '../components/data-state/DataStateMeta.internals.js';
import { getSloLabel, getSloTone } from '../components/data-state/DataSloBadge.internals.js';

const now = 1_800_000_000_000;
const snapshot = (authority = {}, rest = {}) => ({
  ok: true, source: 'snapshot', freshness: 'fresh', fallbackUsed: true,
  validation: { passed: true }, slo: { passed: true, score: 100 },
  ...rest,
  data: { authority: { effective: 'cloudflare_preview', fetchedAt: now - 1000, fallback: false, ...authority }, ...rest.data },
});

describe('Main news status presentation', () => {
  it.each(['cloudflare_preview', 'github_static'])('does not label normal %s delivery fallback', effective => {
    const env = snapshot({ effective });
    const projected = { ...env, ...getMainNewsStatus(env, now) };
    expect(projected.fallbackUsed).toBe(false);
    expect(getSourceLabel(projected.source, projected.fallbackUsed)).toBe('snapshot');
    expect(getBannerMessage({ envelope: projected, label: 'News' })).toBe('News is ready.');
  });
  it('keeps actual failover distinct from freshness', () => {
    const env = snapshot({ effective: 'github_static', fallback: true });
    const projected = { ...env, ...getMainNewsStatus(env, now) };
    expect(projected.freshness).toBe('fresh');
    expect(projected.fallbackUsed).toBe(true);
    expect(getBannerMessage({ envelope: projected, label: 'News' })).toContain('fallback');
  });
  it('recognizes actual live fallback and retained data', () => {
    const live = snapshot({}, { source: 'live', data: { summaries: [{ fetchDiagnostics: { servedFrom: 'live-fallback' } }] } });
    expect(getMainNewsStatus(live, now).fallbackUsed).toBe(true);
    expect(getMainNewsStatus(snapshot({}, { retainedLastKnownGood: true }), now)).toMatchObject({ freshness: 'stale', fallbackUsed: true });
  });
  it('rechecks the original snapshot epoch as time advances', () => {
    const env = snapshot({ fetchedAt: now });
    expect(getMainNewsStatus(env, now + SECTION_SNAPSHOT_MAX_AGE_MS).freshness).toBe('fresh');
    expect(getMainNewsStatus(env, now + SECTION_SNAPSHOT_MAX_AGE_MS + 1).freshness).toBe('stale');
    expect(getMainNewsStatus(snapshot({ fetchedAt: null }), now).freshness).toBe('unknown');
  });
  it('does not promote unknown freshness or missing scores', () => {
    expect(getMainNewsStatus({ source: 'unknown' }, now).freshness).toBe('unknown');
    expect(getSloLabel(null, null)).toBe('SLO unknown');
    expect(getSloTone(null, null)).toBe('neutral');
    expect(getSloLabel(0, true)).toBe('SLO 0');
  });
  it('counts unique actual warnings without counting informational entries', () => {
    const env = { validation: { warnings: ['duplicate', { section: 'world', severity: 'info' }, { section: 'local', severity: 'warn' }] },
      slo: { warnings: ['duplicate', 'other'] } };
    expect(getWarningCount(env)).toBe(3);
    expect(getWarningMessages(env)).toEqual(['duplicate', { section: 'local', severity: 'warn' }, 'other']);
  });
});
