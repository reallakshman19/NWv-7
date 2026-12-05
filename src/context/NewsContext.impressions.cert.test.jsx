// @vitest-environment jsdom
import React, { useEffect } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import NewsSection from '../components/NewsSection.jsx';
import { NewsProvider, useNews } from './NewsContext.jsx';

const mocks = vi.hoisted(() => ({ record: vi.fn(), load: vi.fn() }));
vi.mock('../data/datasets/sectionsDataset.js', () => ({ load: mocks.load }));
vi.mock('../utils/storage.js', async original => ({
  ...await original(),
  getSettings: () => ({}),
  incrementViewCount: mocks.record,
}));
vi.mock('./SettingsContext.jsx', () => ({ useSettings: () => ({ settingsVersion: 1 }) }));
vi.mock('../adapters/breakingSnapshotFetcher.js', () => ({ loadFreshBreakingItems: async () => [] }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('records one actual card impression across repeated refreshes and visibility callbacks', async () => {
  let receiveIntersections;
  const observe = vi.fn();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback) { receiveIntersections = callback; }
    observe = observe;
    disconnect() {}
  });
  mocks.load.mockResolvedValue({
    ok: true,
    freshness: 'fresh',
    data: { sections: {}, frontPage: [{ id: 'story-1', title: 'Flood alert' }] },
  });

  let refresh;
  function Page({ showCards }) {
    const { newsData, refreshNews } = useNews();
    useEffect(() => {
      refresh = refreshNews;
    }, [refreshNews]);
    return showCards ? <NewsSection id="top-stories" title="Top Stories" news={newsData.frontPage || []} /> : null;
  }
  const { rerender } = render(<NewsProvider><Page showCards={false} /></NewsProvider>);
  await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(1));
  for (let i = 0; i < 3; i++) {
    await act(async () => { await refresh(); });
  }
  expect(mocks.load).toHaveBeenCalledTimes(4);
  expect(screen.queryByRole('article')).toBeNull();
  expect(mocks.record).not.toHaveBeenCalled();

  rerender(<NewsProvider><Page showCards /></NewsProvider>);
  const card = screen.getByRole('article');
  expect(observe).toHaveBeenCalledWith(card);
  receiveIntersections([{ target: card, isIntersecting: true, intersectionRatio: 0.05 }]);
  expect(mocks.record).not.toHaveBeenCalled();
  const visible = { target: card, isIntersecting: true, intersectionRatio: 0.75 };
  receiveIntersections([visible]);
  receiveIntersections([visible]);
  await act(async () => { await refresh(); });
  receiveIntersections([visible]);
  expect(mocks.record).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ id: 'story-1' })]);
});

it('queues one genuinely hard acquisition if a pull happens during boot', async () => {
  mocks.load.mockReset();
  let finishBoot;
  let finishHard;
  mocks.load
    .mockImplementationOnce(() => new Promise(resolve => { finishBoot = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { finishHard = resolve; }));
  let news;
  function Page() {
    const value = useNews();
    useEffect(() => { news = value; }, [value]);
    return null;
  }
  render(<NewsProvider><Page /></NewsProvider>);
  await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(1));

  let hard;
  await act(async () => {
    hard = news.refreshNews(null, { hard: true });
    expect(news.refreshNews(null, { hard: true })).toBe(hard);
  });
  expect(mocks.load).toHaveBeenCalledTimes(1);
  const summary = title => ({ ok: true, data: { sections: { world: [{ title }] }, frontPage: [{ title }] } });
  await act(async () => { finishBoot(summary('Boot')); });
  expect(mocks.load).toHaveBeenCalledTimes(2);
  expect(mocks.load).toHaveBeenLastCalledWith(expect.objectContaining({ forceRefresh: true, hardRefresh: true }));
  expect(news.loading).toBe(true);
  expect(news.newsData.world[0].title).toBe('Boot');
  await act(async () => { finishHard(summary('Refreshed')); await hard; });
  expect(news.loading).toBe(false);
  expect(news.newsData.world[0].title).toBe('Refreshed');
});

it('does not blank World or Top Stories when India is the only lane to refresh', async () => {
  mocks.load.mockReset();
  const article = id => ({ id, title: id, url: `https://wire.example/${id}`, publishedAt: new Date().toISOString() });
  const world = article('world-original');
  const front = article('front-original');
  mocks.load.mockResolvedValueOnce({ ok: true, freshness: 'fresh', data: {
    sections: { world: [world], india: [article('india-original')] },
    loadedSections: ['world', 'india'], frontPage: [front],
  } }).mockResolvedValueOnce({ ok: true, freshness: 'fresh', data: {
    sections: { world: [], india: [article('india-latest')] }, frontPage: [],
    loadedSections: ['world', 'india'], failedSections: [{ section: 'world', error: 'timeout' }],
  } });
  let news;
  function Read() {
    const value = useNews();
    useEffect(() => { news = value; }, [value]);
    return null;
  }
  render(<NewsProvider><Read /></NewsProvider>);
  await waitFor(() => expect(news.newsData.world).toEqual([world]));
  const worldSuccess = news.envelope.data.refreshStatus.world.lastSuccessAt;
  await act(async () => { await news.refreshNews(null, { hard: true }); });
  expect(news.envelope.freshness).toBe('stale');
  expect(news.envelope.data.sections.world).toEqual([world]);
  expect(news.newsData.frontPage).toEqual([front]);
  expect(news.newsData.india[0].id).toBe('india-latest');
  expect(news.envelope.data.refreshStatus.world).toMatchObject({ state: 'retained', lastSuccessAt: worldSuccess });
});
