// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

it('allows a verified empty RSS feed only when the caller requests that behavior', async () => {
  const result = '<rss version="2.0"><channel><title>Nothing matching</title></channel></rss>';
  const fetchMock = vi.fn(async () => ({ ok: true, text: async () => result, json: async () => ({ status: 'fail' }) }));
  vi.stubGlobal('fetch', fetchMock);
  const { proxyManager } = await import('./proxyManager.js');
  await expect(proxyManager.fetchViaProxy('https://example.com/rss', { acceptEmpty: true }))
    .resolves.toMatchObject({ items: [], verifiedFeed: true });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await expect(proxyManager.fetchViaProxy('https://example.com/rss')).rejects.toThrow(/All proxies failed/);
});

it('does not treat unrelated HTML as a verified empty search', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true, text: async () => '<html><body>Rate limited</body></html>', json: async () => ({ status: 'fail' }),
  })));
  const { proxyManager } = await import('./proxyManager.js');
  await expect(proxyManager.fetchViaProxy('https://example.com/rss', { acceptEmpty: true }))
    .rejects.toThrow(/All proxies failed/);
});

it('stops proxy fallback after the topic lookup is canceled', async () => {
  const controller = new AbortController();
  const fetchMock = vi.fn(async (_url, { signal }) => {
    controller.abort();
    signal.throwIfAborted();
  });
  vi.stubGlobal('fetch', fetchMock);
  const { proxyManager } = await import('./proxyManager.js');
  await expect(proxyManager.fetchViaProxy('https://example.com/rss', { signal: controller.signal }))
    .rejects.toMatchObject({ name: 'AbortError' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
