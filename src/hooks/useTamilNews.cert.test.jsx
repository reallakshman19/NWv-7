// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const load = vi.fn();
vi.mock('../adapters/buzzRetentionFetcher.js', () => ({ loadTamilRetainedSnapshot: load }));
const rows = [{ title: 'செய்தி', url: 'https://desk.example/1' }];
const good = { ok: true, sections: { 'tamil-news': rows } };

describe('useTamilNews', () => {
  let useTamilNews;
  beforeEach(async () => { vi.resetModules(); load.mockReset(); ({ useTamilNews } = await import('./useTamilNews.js')); });

  it('downloads nothing until it is wanted, then once for several pages', async () => {
    load.mockResolvedValue(good);
    const { result, rerender } = renderHook(({ on }) => useTamilNews(on), { initialProps: { on: false } });
    await act(async () => { await result.current.reload(); });
    expect(load).not.toHaveBeenCalled();
    rerender({ on: true });
    await waitFor(() => expect(result.current.stories).toEqual(rows));
    const other = renderHook(() => useTamilNews(true));
    await waitFor(() => expect(other.result.current.loaded).toBe(true));
    expect(load).toHaveBeenCalledTimes(1);
    rerender({ on: false });
    expect(result.current.stories).toEqual([]);
  });

  it('keeps what is on the page when a refresh fails', async () => {
    load.mockResolvedValueOnce(good).mockResolvedValue({ ok: false, sections: {} });
    const { result } = renderHook(() => useTamilNews(true));
    await waitFor(() => expect(result.current.stories).toEqual(rows));
    await act(async () => { await result.current.reload(); });
    expect(load).toHaveBeenCalledTimes(2);
    expect(result.current.stories).toEqual(rows);
  });

  it('says so when nothing could be loaded', async () => {
    load.mockResolvedValue({ ok: false, sections: {} });
    const { result } = renderHook(() => useTamilNews(true));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.stories).toEqual([]);
  });
});
