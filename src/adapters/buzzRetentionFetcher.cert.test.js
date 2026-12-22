import { describe, expect, it, vi } from 'vitest';
import {
  qualifyBuzzRetainedSnapshot, loadBuzzRetainedSnapshot,
} from './buzzRetentionFetcher.js';

const H = 3_600_000;
const NOW = Date.parse('2026-11-21T06:00:00Z');
const article = (more = {}) => ({
  id: 'tamil-story',
  title: 'Vijay Tamil cinema update',
  url: 'https://publisher.example/tamil',
  publishedAt: NOW - 5 * H,
  firstSeenAt: NOW,
  lastVerifiedAt: NOW,
  buzzSection: 'entertainment',
  sourceSection: 'entertainment',
  timestampConfidence: 'high',
  publishedAtSource: 'feed_timestamp',
  retention: { freshUntil: NOW + 31 * H, displayUntil: NOW + 36 * H },
  ...more,
});
const snapshot = (items = [article()], more = {}) => ({
  schemaVersion: 1, kind: 'buzz_rolling_retention',
  policyVersion: 'buzz-retention-v1', generatedAt: NOW,
  maxItems: 400, maxBytes: 3_000_000, items,
  ...more,
});

describe('Buzz rolling JSON browser fail-closed admission', () => {
  it('renders qualified Entertainment stories with provenance', () => {
    const qualified = qualifyBuzzRetainedSnapshot(snapshot(), NOW);
    expect(qualified.ok).toBe(true);
    expect(qualified.sections.entertainment).toHaveLength(1);
    expect(qualified.sections.entertainment[0]._buzzRetained).toBe(true);
  });

  it('rejects 7d overflow, expired or cancelled stories', () => {
    const old = article({ publishedAt: NOW - 8 * 24 * H });
    expect(qualifyBuzzRetainedSnapshot(snapshot([old]), NOW).ok).toBe(false);
    expect(qualifyBuzzRetainedSnapshot(snapshot([article({
      retention: { displayUntil: NOW - 1 },
    })]), NOW).ok).toBe(false);
    expect(qualifyBuzzRetainedSnapshot(snapshot([article({ status: 'withdrawn' })]), NOW).ok).toBe(false);
  });

  it('degrades stale generation but retains eligible stories until their own expiry', () => {
    const stored = article({
      publishedAt: NOW - 20 * H, firstSeenAt: NOW - 13 * H,
      lastVerifiedAt: NOW - 13 * H,
      retention: { freshUntil: NOW + 16 * H, displayUntil: NOW + 23 * H },
    });
    const stale = qualifyBuzzRetainedSnapshot(snapshot([stored], { generatedAt: NOW - 13 * H }), NOW);
    expect(stale.ok).toBe(true);
    expect(stale.stale).toBe(true);
    expect(stale.reason).toBe('stale_buzz_retention_snapshot');
    expect(stale.items).toHaveLength(1);
    expect(qualifyBuzzRetainedSnapshot(snapshot([{ ...stored,
      retention: { ...stored.retention, displayUntil: NOW - 1 },
    }], { generatedAt: NOW - 13 * H }), NOW).ok).toBe(false);
    expect(qualifyBuzzRetainedSnapshot(snapshot([article()], {
      generatedAt: NOW - 13 * H,
    }), NOW).ok).toBe(false); // cannot be verified after file was generated
    expect(qualifyBuzzRetainedSnapshot(snapshot([article()], { maxBytes: 10_000_000 }), NOW).ok).toBe(false);
  });

  it('fetches from the released Pages path, never raw main', async () => {
    const { buzzRetentionUrl } = await import('./buzzRetentionFetcher.js');
    expect(buzzRetentionUrl()).toContain('/newsdata/buzz_retained_latest.json');
    expect(buzzRetentionUrl()).not.toContain('raw.githubusercontent.com');
  });

  it('does not accept clockless or low-confidence stories', () => {
    expect(qualifyBuzzRetainedSnapshot(snapshot([article({ publishedAt: null })]), NOW).ok).toBe(false);
    expect(qualifyBuzzRetainedSnapshot(snapshot([article({ timestampConfidence: 'low' })]), NOW).ok).toBe(false);
    expect(qualifyBuzzRetainedSnapshot(snapshot([article({ url: 'javascript:evil()' })]), NOW).ok).toBe(false);
  });

  it('uses safe fallback when GitHub sidecar is missing', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    const result = await loadBuzzRetainedSnapshot({ now: NOW, fetcher, url: 'https://example.com/snapshot' });
    expect(result.ok).toBe(false);
    expect(result.sections).toEqual({});
  });

  it('fetches a real serialized JSON contract without claiming fresh source authority', async () => {
    const text = JSON.stringify(snapshot());
    const fetcher = vi.fn().mockResolvedValue({ ok: true, headers: { get: () => String(text.length) },
      text: async () => text });
    const result = await loadBuzzRetainedSnapshot({ now: NOW, fetcher, url: 'https://example.com/snapshot' });
    expect(result.ok).toBe(true);
    expect(result.items[0]._buzzRetentionSource).toBe('github_rss_rolling');
  });

  it('admits eligible stories after a six-second cold Pages transfer instead of blanking the tabs', async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn(() => new Promise(resolve => setTimeout(() => resolve({
        ok: true, text: async () => JSON.stringify(snapshot()),
      }), 6000)));
      const pending = loadBuzzRetainedSnapshot({ now: NOW, fetcher, url: '/newsdata/file.json' });
      await vi.advanceTimersByTimeAsync(6000);
      expect((await pending).items).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('times out a stalled body and aborts its transfer', async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn().mockResolvedValue({ ok: true, text: () => new Promise(() => {}) });
      const pending = loadBuzzRetainedSnapshot({ now: NOW, fetcher, url: '/newsdata/file.json' });
      await vi.advanceTimersByTimeAsync(8000);
      expect(await pending).toMatchObject({ ok: false, failed: true, reason: 'buzz_retention_timeout' });
      expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

});

describe('Hub categories share the retention contract under their own policy', () => {
  const hubFile = more => snapshot([article({ buzzSection: 'sports', sourceSection: 'sports', hubGroup: 'cricket' })],
    { kind: 'hub_rolling_retention', policyVersion: 'hub-retention-v1', ...more });
  const read = async (value, load) => load({ now: NOW, url: 'https://example.com/hub',
    fetcher: async () => ({ ok: true, headers: new Headers(), text: async () => JSON.stringify(value) }) });
  it('admits sports only from the Hub file', async () => {
    const { loadHubRetainedSnapshot } = await import('./buzzRetentionFetcher.js');
    const hub = await read(hubFile(), loadHubRetainedSnapshot);
    expect(hub.ok).toBe(true);
    expect(hub.sections.sports[0]).toMatchObject({ hubGroup: 'cricket', _buzzRetained: true, _buzzRetentionSource: 'github_rss_hub' });
    expect((await read(hubFile(), loadBuzzRetainedSnapshot)).ok).toBe(false);
    expect((await read(snapshot(), loadHubRetainedSnapshot)).ok).toBe(false);
  });
});
