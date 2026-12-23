// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FollowingPage from './FollowingPage.jsx';
import TopicDetail from './TopicDetail.jsx';
import { TopicProvider, useTopics } from '../context/TopicContext.jsx';
import { FOLLOWING_CACHE_KEY } from '../services/followingDesk.js';
import { FOLLOWING_ALERTS_KEY } from '../services/followingWatch.js';
import { LIST_PAGE, TOPIC_STORE, readList, readResults } from '../services/topicStore.js';

const fixtures = vi.hoisted(() => ({
  topics: [], articles: {}, fetch: vi.fn(), buzz: vi.fn(), hub: vi.fn(), store: vi.fn(), refresh: vi.fn(), notify: vi.fn(), history: new Set(),
}));

vi.mock('../context/NewsContext.jsx', () => ({
  useNews: () => ({ newsData: fixtures.articles, loading: false, refreshNews: fixtures.refresh }),
}));
vi.mock('../services/topicService.js', () => ({ fetchTopicNews: fixtures.fetch }));
// Never the real repository: its contents change all day.
vi.mock('../services/topicStore.js', async original => ({ ...(await original()), loadTopicStore: fixtures.store }));
vi.mock('../adapters/buzzRetentionFetcher.js', () => ({ loadBuzzRetainedSnapshot: fixtures.buzz, loadHubRetainedSnapshot: fixtures.hub }));
vi.mock('../utils/storage.js', () => ({
  getSettings: () => ({ followedTopics: fixtures.topics, topicNotifications: false }),
  addFollowedTopic: topic => {
    const saved = { ...topic, id: topic.name.toLowerCase() };
    fixtures.topics = [...fixtures.topics, saved];
    return { ok: true, topic: saved };
  },
  removeFollowedTopic: id => {
    fixtures.topics = fixtures.topics.filter(item => item.id !== id);
    return { ok: true };
  },
  updateFollowedTopic: (id, change) => {
    fixtures.topics = fixtures.topics.map(item => (item.id === id ? { ...item, ...change, id } : item));
    return { ok: true };
  },
  addReadArticle: item => { fixtures.history.add(item.url); return { ok: true }; },
  isArticleRead: item => fixtures.history.has(item.url),
}));
vi.mock('../utils/notifications.js', () => ({ sendNotification: fixtures.notify }));

const tcs = { id: 'tcs', name: 'TCS', query: 'TCS', options: { timeRange: '7d' } };
function makeStory(title = 'TCS signs new deal', path = 'deal') {
  return { title, url: 'https://example.com/' + path, publishedAt: Date.now() - 60000 };
}
function WatchProbe() {
  const topics = useTopics();
  return <>
    <output aria-label="Following elsewhere">{topics.updates.map(article => article.title).join(', ')}</output>
    <button onClick={() => topics.removeTopic(fixtures.topics[0].id)}>Unfollow in test</button>
  </>;
}
function open(path = '/following') {
  render(<TopicProvider><MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/following" element={<FollowingPage />} />
      <Route path="/elsewhere" element={<WatchProbe />} />
      <Route path="/following/:topicId" element={<TopicDetail />} />
    </Routes>
  </MemoryRouter></TopicProvider>);
}

beforeEach(() => {
  fixtures.topics = [];
  fixtures.articles = {};
  fixtures.fetch.mockReset();
  fixtures.buzz.mockReset().mockResolvedValue({ ok: false });
  fixtures.hub.mockReset().mockResolvedValue({ ok: false });
  fixtures.store.mockReset().mockResolvedValue(null);
  fixtures.refresh.mockReset();
  fixtures.notify.mockReset();
  fixtures.history.clear();
  localStorage.clear();
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe('Following desk', () => {
  it('follows and unfollows immediately with no search request, and never leaves a ghost card', () => {
    open();
    expect(screen.getByText('No topics followed yet')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Topic name' }), { target: { value: 'TCS' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Time window' }), { target: { value: '24h' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(screen.getByText(/You can still follow/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    expect(screen.getByRole('link', { name: 'TCS', exact: true })).toBeTruthy();
    expect(fixtures.topics[0].options.timeRange).toBe('24h');
    expect(screen.getByText('Last 1 day')).toBeTruthy();
    expect(fixtures.fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Unfollow TCS' }));
    expect(screen.queryByRole('link', { name: 'TCS', exact: true })).toBeNull();
  });

  it('shows local matches first and shares them with the detail route without another request', () => {
    fixtures.topics = [tcs];
    fixtures.articles = { world: [makeStory()] };
    open();
    expect(screen.getByRole('link', { name: 'TCS signs new deal' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'TCS', exact: true }));
    expect(screen.getByRole('heading', { name: 'TCS' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'TCS signs new deal' })).toBeTruthy();
    expect(fixtures.fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'TCS signs new deal' }));
    expect(screen.queryByText('Unread', { exact: true })).toBeNull();
  });

  it('finds a Rajini story in the same-site Buzz publication without wider search', async () => {
    fixtures.buzz.mockResolvedValue({ ok: true, items: [makeStory('Rajinikanth film archive', 'film')] });
    open();
    expect(fixtures.buzz).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Topic name' }), { target: { value: 'Rajini' } });
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    expect(await screen.findByRole('link', { name: 'Rajinikanth film archive' })).toBeTruthy();
    expect(fixtures.buzz).toHaveBeenCalledTimes(1);
    expect(fixtures.fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Rajini', exact: true }));
    expect(screen.getByRole('link', { name: 'Rajinikanth film archive' })).toBeTruthy();
    expect(fixtures.buzz).toHaveBeenCalledTimes(1);
  });

  it('finds Hub stories by their sport even when the headline never names it, and keeps them after reload', async () => {
    fixtures.topics = [{ id: 'cricket', name: 'Cricket', query: 'cricket', options: { timeRange: '7d' } }];
    fixtures.buzz.mockRejectedValue(new Error('offline'));
    fixtures.hub.mockResolvedValue({ ok: true, items: [
      { ...makeStory('Nicholas Pooran named LSG captain', 'pooran'), hubGroup: 'cricket' },
      { ...makeStory('Arsenal sign new goalkeeper', 'arsenal'), hubGroup: 'football' },
      { ...makeStory('Unlabelled squad news', 'squad') },
    ] });
    open();
    expect(await screen.findByRole('link', { name: 'Nicholas Pooran named LSG captain' })).toBeTruthy();
    expect(screen.queryByText('Arsenal sign new goalkeeper')).toBeNull();
    expect(screen.queryByText('Unlabelled squad news')).toBeNull();
    expect(fixtures.fetch).not.toHaveBeenCalled();
    cleanup();
    fixtures.hub.mockResolvedValue({ ok: false });
    open();
    expect(screen.getByRole('link', { name: 'Nicholas Pooran named LSG captain' })).toBeTruthy();
  });

  it('keeps watching on another app route and stops polling when the last topic is unfollowed', async () => {
    vi.useFakeTimers();
    try {
      fixtures.topics = [tcs];
      fixtures.buzz.mockResolvedValueOnce({ ok: true, items: [makeStory('TCS first update', 'first')] })
        .mockImplementation(() => Promise.resolve({ ok: true, items: [makeStory('TCS second update', 'second')] }));
      open('/elsewhere');
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      const output = screen.getByLabelText('Following elsewhere');
      expect(output.textContent).toContain('first update');
      await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60 * 1000); });
      expect(output.textContent).toContain('second update');
      expect(output.textContent).toContain('first update');
      expect(fixtures.buzz).toHaveBeenCalledTimes(2);
      expect(fixtures.fetch).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Unfollow in test' }));
      await act(async () => { await vi.advanceTimersByTimeAsync(30 * 60 * 1000); });
      expect(output.textContent).toBe('');
      expect(fixtures.buzz).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends one opt-in browser alert for a new match across later checks', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Notification', { permission: 'granted' });
    try {
      fixtures.topics = [tcs];
      localStorage.setItem(FOLLOWING_ALERTS_KEY, '1');
      let latest = null;
      fixtures.buzz.mockImplementation(async () => ({
        ok: true, items: latest ? [latest] : [makeStory('TCS history', 'history')],
      }));
      open('/elsewhere');
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(fixtures.notify).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      latest = { ...makeStory('TCS newly published', 'new'), publishedAt: Date.now() };
      await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60 * 1000); });
      expect(fixtures.notify).toHaveBeenCalledTimes(1);
      expect(fixtures.notify).toHaveBeenCalledWith('New story in Following',
        expect.objectContaining({ data: { newsnweatherFollowing: true } }));
      await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60 * 1000); });
      expect(fixtures.notify).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('keeps available results when an explicitly requested broader search fails', async () => {
    fixtures.topics = [tcs];
    fixtures.articles = { world: [makeStory()] };
    fixtures.fetch.mockResolvedValue({ ok: false, error: 'source down' });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Search more sources' }));
    await waitFor(() => expect(screen.getByText(/Keeping available stories/)).toBeTruthy());
    expect(fixtures.fetch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'TCS signs new deal' })).toBeTruthy();
  });

  it('distinguishes a successful empty feed and preserves old matches', async () => {
    fixtures.topics = [tcs];
    fixtures.articles = { world: [makeStory()] };
    fixtures.fetch.mockResolvedValue({ ok: true, data: [] });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Search more sources' }));
    await waitFor(() => expect(screen.getByText(/No additional matches/)).toBeTruthy());
    expect(screen.queryByText(/Broader search unavailable/)).toBeNull();
    expect(screen.getByRole('link', { name: 'TCS signs new deal' })).toBeTruthy();
  });

  it('does not repopulate a removed topic or its disk cache when its pending lookup completes', async () => {
    fixtures.topics = [tcs];
    let resolve;
    fixtures.fetch.mockImplementation(() => new Promise(done => { resolve = done; }));
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Search more sources' }));
    expect(screen.getByRole('button', { name: 'Searching…' }).disabled).toBe(true);
    const lookupSignal = fixtures.fetch.mock.calls[0][1].signal;
    fireEvent.click(screen.getByRole('button', { name: 'Unfollow TCS' }));
    expect(lookupSignal.aborted).toBe(true);
    await act(async () => resolve({ ok: true, data: [makeStory()] }));
    expect(screen.queryByRole('link', { name: 'TCS signs new deal' })).toBeNull();
    expect(JSON.parse(localStorage.getItem(FOLLOWING_CACHE_KEY))).toEqual({});
  });
});

describe('Following stories', () => {
  const reports = [
    { ...makeStory('TCS wins Reserve Bank payments contract', 'a'), source: 'Alpha' },
    { ...makeStory('Reserve Bank payments contract goes to TCS', 'b'), source: 'Beta' },
    { ...makeStory('TCS opens Muscat campus', 'c'), source: 'Gamma' },
  ];

  it('groups reports of one story, opens it, and remembers a muted story', () => {
    fixtures.topics = [tcs];
    fixtures.articles = { world: reports };
    open('/following/tcs');
    expect(screen.getByText('2 stories from 3 reports', { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Reserve Bank/ }));
    const view = screen.getByRole('article', { name: 'Story' });
    expect(view.textContent).toContain('2 sources · 2 reports');
    expect(view.querySelectorAll('.following-reports a')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: '← All stories' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Mute story' })[0]);
    expect(screen.getByText('Muted stories (1)')).toBeTruthy();
    cleanup();
    open('/following/tcs');
    expect(screen.getByText('Muted stories (1)')).toBeTruthy();
  });

  it('sends no topic anywhere until automatic search is accepted, then searches and can be turned off', async () => {
    vi.stubEnv('VITE_STATIC_FRONTEND', 'true');
    vi.useFakeTimers();
    try {
      fixtures.topics = [tcs];
      fixtures.fetch.mockResolvedValue({ ok: true, data: reports });
      open();
      await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
      expect(fixtures.fetch).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Search automatically' }));
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(fixtures.fetch).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/2 stories from 3 reports/)).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(20 * 60_000); });
      expect(fixtures.fetch).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(12 * 60_000); });
      expect(fixtures.fetch).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByRole('checkbox', { name: /Search my topics/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(3 * 60 * 60_000); });
      expect(fixtures.fetch).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never searches by itself where only public relays are available', async () => {
    vi.useFakeTimers();
    try {
      fixtures.topics = [tcs];
      open();
      expect(screen.queryByRole('button', { name: 'Search automatically' })).toBeNull();
      expect(screen.getByText(/public relay services/)).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60 * 60_000); });
      expect(fixtures.fetch).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('with a public topic list', () => {
    const chess = { id: 'chess', name: 'Chess', query: 'Chess', options: { timeRange: '7d' } };
    const found = (search, reports, hoursAgo = 2) => ({ search, checkedAt: Date.now() - hoursAgo * 3_600_000, reports: reports.map(row => ({ ...row, source: 'Desk' })) });
    const stored = (list, topics = []) => ({ version: list + topics.length, listed: readList(list), found: readResults({ topics }) });

    it('shows what was found while the app was closed, sending nothing', async () => {
      fixtures.topics = [tcs, chess];
      fixtures.store.mockResolvedValue(stored('TCS', [found('TCS', [makeStory('TCS wins port order', 'port')])]));
      open();
      expect(await screen.findByRole('link', { name: 'TCS wins port order' })).toBeTruthy();
      expect(screen.getByText(/1 story from 1 report · searched 2h ago/)).toBeTruthy();
      expect(screen.getByText(/Not on it:/).textContent).toContain('Not on it: Chess.');
      expect(fixtures.fetch).not.toHaveBeenCalled();
      cleanup();
      fixtures.store.mockRejectedValue(new Error('offline'));
      open();
      expect(screen.getByRole('link', { name: 'TCS wins port order' })).toBeTruthy();
    });

    it('fills a topic as soon as it is followed, but not one that is paused', async () => {
      fixtures.topics = [{ ...tcs, options: { ...tcs.options, paused: true } }];
      fixtures.store.mockResolvedValue(stored('TCS\nChess', [found('TCS', [makeStory('TCS wins port order', 'port')]), found('Chess', [makeStory('Chess final begins', 'final')])]));
      open();
      await screen.findByRole('heading', { name: 'Automatic search' });
      expect(screen.queryByRole('link', { name: 'TCS wins port order' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: '＋ Add topic' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Topic name' }), { target: { value: 'Chess' } });
      fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
      expect(await screen.findByRole('link', { name: 'Chess final begins' })).toBeTruthy();
      expect(screen.getByText(/Your topics are all on it/)).toBeTruthy();
    });

    it('says when a listed topic still waits, and copies the topics for the list', async () => {
      const writeText = vi.fn(async () => {});
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      try {
        fixtures.topics = [tcs, chess];
        fixtures.store.mockResolvedValue(stored('TCS'));
        open();
        expect(await screen.findByText(/first search soon/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Copy my topics' }));
        expect(await screen.findByText('Copied.')).toBeTruthy();
        expect(writeText).toHaveBeenCalledWith('# One topic per line.\nTCS\nChess\n');
        expect(screen.getByRole('textbox', { name: 'My topics as a list' }).value).toContain('Chess');
        expect(screen.getByRole('link', { name: 'Open the list' })).toMatchObject({ href: LIST_PAGE, rel: 'noreferrer' });
        expect(screen.getByText(/sign in to GitHub as/).textContent).toContain(`as ${TOPIC_STORE.split('/')[0]}, copy`);
      } finally { delete navigator.clipboard; }
    });
  });

  it('edits and pauses a topic without losing it', () => {
    fixtures.topics = [tcs];
    fixtures.articles = { world: reports };
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Edit TCS' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Leave out' }), { target: { value: 'Muscat, ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(fixtures.topics[0].options.excludeTerms).toEqual(['Muscat']);
    expect(screen.queryByRole('link', { name: 'TCS opens Muscat campus' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pause TCS' }));
    expect(fixtures.topics[0].options).toMatchObject({ paused: true, excludeTerms: ['Muscat'] });
    expect(screen.getByRole('button', { name: 'Resume TCS' })).toBeTruthy();
  });

  it('opens setup filled in from a Hub story', () => {
    open('/following?follow=Ben%20Stokes%20appointed%20Kolkata%20Knight%20Riders%20captain&type=story');
    expect(screen.getByRole('textbox', { name: 'Topic name' }).value).toBe('Ben Stokes appointed Kolkata Knight Riders captain');
    expect(screen.getByRole('textbox', { name: 'Search words' }).value).toBe('Stokes Kolkata Knight Riders');
    fireEvent.click(screen.getByRole('button', { name: 'Follow' }));
    expect(fixtures.topics[0]).toMatchObject({ query: 'Stokes Kolkata Knight Riders', options: { type: 'story', timeRange: '30d' } });
  });
});
