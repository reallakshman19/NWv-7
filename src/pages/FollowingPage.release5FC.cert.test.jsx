// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FollowingPage from './FollowingPage.jsx';
import TopicDetail from './TopicDetail.jsx';
import { TopicProvider } from '../context/TopicContext.jsx';
import { FOLLOWING_CACHE_KEY } from '../services/followingDesk.js';

const fixtures = vi.hoisted(() => ({
  topics: [], articles: {}, fetch: vi.fn(), buzz: vi.fn(), refresh: vi.fn(), history: new Set(),
}));

vi.mock('../context/NewsContext.jsx', () => ({
  useNews: () => ({ newsData: fixtures.articles, loading: false, refreshNews: fixtures.refresh }),
}));
vi.mock('../services/topicService.js', () => ({ fetchTopicNews: fixtures.fetch }));
vi.mock('../adapters/buzzRetentionFetcher.js', () => ({ loadBuzzRetainedSnapshot: fixtures.buzz }));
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
  addReadArticle: item => { fixtures.history.add(item.url); return { ok: true }; },
  isArticleRead: item => fixtures.history.has(item.url),
}));
vi.mock('../utils/notifications.js', () => ({ sendNotification: vi.fn() }));

const tcs = { id: 'tcs', name: 'TCS', query: 'TCS', options: { timeRange: '7d' } };
function makeStory(title = 'TCS signs new deal', path = 'deal') {
  return { title, url: 'https://example.com/' + path, publishedAt: Date.now() - 60000 };
}
function open(path = '/following') {
  render(<TopicProvider><MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/following" element={<FollowingPage />} />
      <Route path="/following/:topicId" element={<TopicDetail />} />
    </Routes>
  </MemoryRouter></TopicProvider>);
}

beforeEach(() => {
  fixtures.topics = [];
  fixtures.articles = {};
  fixtures.fetch.mockReset();
  fixtures.buzz.mockReset().mockResolvedValue({ ok: false });
  fixtures.refresh.mockReset();
  fixtures.history.clear();
  localStorage.clear();
});
afterEach(cleanup);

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
