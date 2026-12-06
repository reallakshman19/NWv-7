// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MarketPage from './MarketPage.jsx';
import { macroStore } from '../market/features/macro/macroStore.js';
import { liveFeedsStore } from '../market/services/liveFeedsPreference.js';
import { useMarketPageViewModel } from '../viewModels/useMarketPageViewModel.js';

vi.mock('../viewModels/useMarketPageViewModel.js', () => ({
  useMarketPageViewModel: vi.fn(),
}));

const mockMarketData = {
  sourceMode: 'free-open-only',
  indices: [
    { name: 'NIFTY 50', symbol: '^NSEI', value: 25000, quoteAt: '2026-11-20T10:00:00Z', change: 10, changePercent: 0.04 },
    { name: 'SENSEX', symbol: '^BSESN', value: 82000, quoteAt: '2026-11-20T10:00:00Z', change: 25, changePercent: 0.03 }
  ],
  globalIndices: [],
  sectorals: [],
  movers: { gainers: [], losers: [] },
  sourceHealth: {
    'nse-indices': { status: 'READY', providerAsOf: '2026-11-20' },
    'tradingview-bse': { status: 'READY', providerAsOf: '2026-11-20' },
    'mfapi': { status: 'READY', providerAsOf: '2026-11-20' },
    'frankfurter': { status: 'READY', providerAsOf: '2026-11-20' }
  }
};

function setupViewModel(overrides = {}) {
  const refreshMarket = vi.fn().mockResolvedValue({ ok: true });
  useMarketPageViewModel.mockReturnValue({
    marketData: mockMarketData,
    rawMarketData: mockMarketData,
    marketSettings: { showIndices: true, showSectorals: true },
    sourceHealth: mockMarketData.sourceHealth,
    sessionState: { label: 'Regular trading' },
    loading: false,
    error: null,
    refreshMarket,
    ...overrides
  });
  return { refreshMarket };
}

beforeEach(() => {
  window.location.hash = '#/markets';
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('NewsnWeather Market Desk R2.1 - WP-10 MarketPage Certification', () => {
  it('WP10-T01: defaults to Overview workspace and renders 9 desktop tabs & 5-control mobile nav', () => {
    setupViewModel();
    render(<MarketPage />);

    // Default Overview workspace verified
    expect(screen.getByRole('heading', { name: 'Market Today', exact: true })).toBeTruthy();

    // 9 Desktop navigation tabs present
    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    expect(within(desktopTablist).getByRole('tab', { name: 'Overview' })).toBeTruthy();
    expect(within(desktopTablist).getByRole('tab', { name: 'Indices & sectors' })).toBeTruthy();
    expect(within(desktopTablist).getByRole('tab', { name: 'Equity' })).toBeTruthy();
    expect(within(desktopTablist).getByRole('tab', { name: 'Portfolio' })).toBeTruthy();
    expect(within(desktopTablist).getByRole('tab', { name: 'Mutual funds' })).toBeTruthy();
    expect(within(desktopTablist).getByRole('tab', { name: 'IPO & events' })).toBeTruthy();
    expect(within(desktopTablist).getByRole('tab', { name: 'Currency & macro' })).toBeTruthy();
    expect(within(desktopTablist).getByRole('tab', { name: 'Investment lab' })).toBeTruthy();
    expect(within(desktopTablist).getByRole('tab', { name: 'Data health' })).toBeTruthy();

    // Mobile navigation bar present with 4 direct tabs + More button
    const mobileTablist = screen.getByRole('tablist', { name: 'Mobile workspaces' });
    expect(within(mobileTablist).getAllByRole('tab').map(tab => tab.textContent)).toEqual(
      ['Overview', 'Indices', 'Stocks', 'Funds']
    );
    const indicesTab = within(mobileTablist).getByRole('tab', { name: 'Indices & sectors' });
    expect(within(mobileTablist).getByRole('tab', { name: 'Stocks' })).toBeTruthy();
    expect(within(mobileTablist).getByRole('tab', { name: 'Funds' })).toBeTruthy();
    expect(within(mobileTablist).getByRole('button', { name: 'More workspaces' })).toBeTruthy();
    fireEvent.click(indicesTab);
    expect(window.location.hash).toBe('#/markets?view=indices');
  });

  it('WP10-T02: keeps embeds off on first load, then mounts the isolated provider when enabled', () => {
    setupViewModel();
    render(<MarketPage />);
    for (const name of ['Market pulse', 'USD/INR trend', 'Watchlist', 'Portfolio', 'What’s ahead']) {
      expect(screen.getByRole('heading', { name, exact: true })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: /Classic Market|Try Market Today/ })).toBeNull();
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Show Live Index Numbers' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Live Feeds: Off' }));
    const bootFrames = document.querySelectorAll('iframe');
    expect(bootFrames).toHaveLength(1);
    expect(bootFrames[0].getAttribute('title')).toBe('India benchmark index quotes from Plenitude Connect');
    expect(bootFrames[0].getAttribute('sandbox')).toBe('allow-scripts allow-same-origin allow-popups');
    expect(bootFrames[0].getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(document.querySelectorAll('iframe[src*="tradingview"]')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Live Feeds: On' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Show Live Index Numbers' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Live Feeds: Off' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('WP10-T03: zero-boot silence: mounting Overview injects 0 third-party TradingView script tags', () => {
    setupViewModel();
    render(<MarketPage />);

    const scripts = document.querySelectorAll('script[src*="tradingview.com"]');
    expect(scripts.length).toBe(0);
  });

  it('loads each approved ECB pair once and keeps OMR and fund lookups user-triggered', async () => {
    setupViewModel();
    const now = new Date('2026-11-24T13:00:00Z');
    const providerDate = '2026-11-23';
    const headline = 'Government publishes the latest fiscal release';
    const fxUrl = 'https://api.frankfurter.dev/v2/rate/usd/inr?providers=ecb';
    const fundUrl = 'https://api.mfapi.in/mf/125497/latest';
    const fetchMock = vi.fn(async url => {
      if (url === fxUrl) return response({ date: providerDate, base: 'USD', quote: 'INR', rate: 92.4 });
      const additionalPair = /^https:\/\/api\.frankfurter\.dev\/v2\/rate\/(eur|gbp)\/inr\?providers=ecb$/.exec(url);
      if (additionalPair) return response({ date: providerDate, base: additionalPair[1].toUpperCase(), quote: 'INR', rate: 100 });
      if (url.endsWith('market_economy_news.json')) return response({
        schemaVersion: 'market-economy-news-v1', checkedAt: now.toISOString(),
        items: [{
          id: '2331234', headline, ministry: 'Ministry of Finance', publishedOn: providerDate,
          url: 'https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2331234&lang=1&reg=20'
        }, ...[2331235, 2331236, 2331237].map(id => ({
          id: String(id), headline: 'Other official release ' + id,
          ministry: 'Ministry of Finance', publishedOn: providerDate,
          url: 'https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=' + id + '&lang=1&reg=20'
        }))]
      });
      if (url === fundUrl) return response({
        status: 'SUCCESS',
        meta: { scheme_code: 125497, scheme_name: 'Example Fund - Direct Plan - Growth' },
        data: [{ date: providerDate, nav: '92.50' }]
      });
      throw new Error('Unexpected provider call: ' + url);
    });
    const response = payload => ({ ok: true, status: 200, json: async () => payload });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.stubGlobal('fetch', fetchMock);
    macroStore.init();
    try {
      const page = render(<React.StrictMode><MarketPage /></React.StrictMode>);

      const usd = screen.getByRole('button', { name: /^USD\/INR/ });
      expect(await within(usd).findByText('92.40')).toBeTruthy();
      expect(fetchMock.mock.calls.filter(([url]) => url === fxUrl)).toHaveLength(1);
      expect(fetchMock.mock.calls.filter(([url]) => /v2\/rate\/(eur|gbp)\/inr\?providers=ecb$/.test(url))).toHaveLength(2);
      expect(fetchMock.mock.calls.some(([url]) => /omr\/inr|mfapi|tradingview|market_economy_news/.test(url))).toBe(false);
      const desktopTabs = screen.getByRole('tablist', { name: 'Desktop workspaces' });
      fireEvent.click(within(desktopTabs).getByRole('tab', { name: 'IPO & events' }));
      expect((await screen.findByRole('link', { name: headline })).getAttribute('href'))
        .toBe('https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2331234&lang=1&reg=20');
      expect(screen.queryByRole('link', { name: 'Other official release 2331237' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Show all 4 headlines' }));
      expect(screen.getByRole('link', { name: 'Other official release 2331237' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Show fewer headlines' }));
      expect(screen.queryByRole('link', { name: 'Other official release 2331237' })).toBeNull();

      fireEvent.click(within(screen.getByRole('tablist', { name: 'Desktop workspaces' })).getByRole('tab', { name: 'Mutual funds' }));
      screen.getByText('Quick NAV lookup', { exact: true }).parentElement.open = true;
      fireEvent.change(screen.getByRole('textbox', { name: 'Scheme name or code' }), { target: { value: '125497' } });
      fireEvent.click(screen.getByRole('button', { name: 'Search funds' }));
      expect(await screen.findByText('Example Fund - Direct Plan - Growth')).toBeTruthy();
      expect(screen.getByText(/Latest reported NAV/)).toBeTruthy();
      expect(fetchMock.mock.calls.filter(([url]) => url === fundUrl)).toHaveLength(1);

      page.unmount();
      fetchMock.mockImplementation(async () => { throw new Error('offline'); });
      window.location.hash = '#/markets?view=ipo-events';
      render(<MarketPage />);
      expect(await screen.findByText('Showing retained official releases.')).toBeTruthy();
      expect(screen.getByRole('link', { name: headline })).toBeTruthy();
      fireEvent.click(within(screen.getByRole('tablist', { name: 'Desktop workspaces' })).getByRole('tab', { name: 'Overview' }));
      expect(within(screen.getByRole('button', { name: /^USD\/INR/ })).getByText('92.40')).toBeTruthy();
    } finally {
      cleanup();
      localStorage.clear();
      macroStore.init();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('WP10-T04: navigates to Indices & Sectors workspace', () => {
    setupViewModel();
    render(<MarketPage />);

    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    fireEvent.click(within(desktopTablist).getByRole('tab', { name: 'Indices & sectors' }));

    expect(window.location.hash).toBe('#/markets?view=indices');
    expect(screen.getByRole('heading', { name: 'Indices' })).toBeTruthy();
    expect(screen.getByText('India Market Board')).toBeTruthy();
  });

  it('WP10-T05: navigates to Equity workspace', () => {
    setupViewModel();
    render(<MarketPage />);

    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    fireEvent.click(within(desktopTablist).getByRole('tab', { name: 'Equity' }));

    expect(window.location.hash).toBe('#/markets?view=equity');
    expect(screen.getByText('NSE Equity Research & Watchlist')).toBeTruthy();
  });

  it('WP10-T06: navigates to Portfolio workspace', () => {
    setupViewModel();
    render(<MarketPage />);

    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    fireEvent.click(within(desktopTablist).getByRole('tab', { name: 'Portfolio' }));

    expect(window.location.hash).toBe('#/markets?view=portfolio');
    expect(screen.getByText(/Analytical P&L Notice/i)).toBeTruthy();
  });

  it('WP10-T07: navigates to Mutual Funds workspace', () => {
    setupViewModel();
    render(<MarketPage />);

    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    fireEvent.click(within(desktopTablist).getByRole('tab', { name: 'Mutual funds' }));

    expect(window.location.hash).toBe('#/markets?view=funds');
    expect(screen.getByText('Mutual Funds Desk')).toBeTruthy();
  });

  it('WP10-T08: navigates to IPO & Events workspace', () => {
    setupViewModel();
    render(<MarketPage />);

    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    fireEvent.click(within(desktopTablist).getByRole('tab', { name: 'IPO & events' }));

    expect(window.location.hash).toBe('#/markets?view=ipo-events');
    expect(screen.getByText('IPO, NFO & Financial Events')).toBeTruthy();
  });

  it('WP10-T09: navigates to Currency & Macro workspace', () => {
    setupViewModel();
    render(<MarketPage />);

    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    fireEvent.click(within(desktopTablist).getByRole('tab', { name: 'Currency & macro' }));

    expect(window.location.hash).toBe('#/markets?view=currency-macro');
    expect(screen.getByText(/Currency & FX Reference Desk|Currency & Macro Indicators/)).toBeTruthy();
  });

  it('WP10-T10: navigates to Investment Lab workspace', () => {
    setupViewModel();
    render(<MarketPage />);

    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    fireEvent.click(within(desktopTablist).getByRole('tab', { name: 'Investment lab' }));

    expect(window.location.hash).toBe('#/markets?view=lab');
    expect(screen.getByText('Investment Lab & Financial Mathematics')).toBeTruthy();
  });

  it('WP10-T11: navigates to Data Health workspace', () => {
    setupViewModel();
    render(<MarketPage />);

    const desktopTablist = screen.getByRole('tablist', { name: 'Desktop workspaces' });
    fireEvent.click(within(desktopTablist).getByRole('tab', { name: 'Data health' }));

    expect(window.location.hash).toBe('#/markets?view=health');
    expect(screen.getByText('Data Health, Rights & Privacy Governance')).toBeTruthy();
  });

  it('WP10-T12: mobile More drawer opens on click and allows navigating to secondary workspaces', () => {
    setupViewModel();
    render(<MarketPage />);

    const moreBtn = screen.getByRole('button', { name: 'More workspaces' });
    fireEvent.click(moreBtn);

    // Dialog menu appears
    const moreMenu = document.getElementById('market-more-menu');
    expect(moreMenu).toBeTruthy();

    // Click Investment lab from the More menu
    const labItem = within(moreMenu).getByRole('menuitem', { name: /Investment lab/i });
    fireEvent.click(labItem);

    expect(window.location.hash).toBe('#/markets?view=lab');
    expect(screen.getByText('Investment Lab & Financial Mathematics')).toBeTruthy();
  });

  it('WP10-T13: MarketDataStatus reports local policy status without claiming full license certification', () => {
    setupViewModel();
    window.location.hash = '#/markets?view=indices';
    render(<MarketPage />);

    expect(screen.queryByText('Policy guard: No local violation detected')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Data status' }));
    expect(screen.getByText('Policy guard: No local violation detected')).toBeTruthy();
    expect(screen.queryByText('Policy: 100% Free/Open')).toBeNull();
    expect(screen.getByText(/Publication: Free\/open mode — no redistributed quotes/i)).toBeTruthy();
  });

  it('WP10-T14: hashchange listener updates active workspace synchronously', () => {
    setupViewModel();
    render(<MarketPage />);

    window.location.hash = '#/markets?view=health';
    fireEvent(window, new Event('hashchange'));

    expect(screen.getByText('Data Health, Rights & Privacy Governance')).toBeTruthy();
  });

  it('WP10-T15: Live Feeds: Off pauses automatic Gold-API and saved-fund boot fetches', async () => {
    setupViewModel();
    localStorage.setItem('newsapp.market.live-embeds.v1', 'false');
    localStorage.setItem('newsapp.market-saved-funds.v1', JSON.stringify(['125497']));
    liveFeedsStore.resetForTest();
    macroStore.init();
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes('api.frankfurter.dev') || String(url).includes('data-api.ecb.europa.eu')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ date: '2026-11-23', base: 'USD', quote: 'INR', rate: 88.42 }),
        };
      }
      throw new Error('Unexpected fetch when Live Feeds is Off: ' + url);
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      render(<MarketPage />);
      await act(async () => {
        await Promise.resolve();
      });
      const calledUrls = fetchMock.mock.calls.map(([url]) => String(url));
      expect(calledUrls.some((u) => u.includes('gold-api.com') || u.includes('api.mfapi.in'))).toBe(false);
    } finally {
      localStorage.clear();
      liveFeedsStore.resetForTest();
      macroStore.init();
      vi.unstubAllGlobals();
    }
  });

  it('WP10-T16: forwards instrument keys from Equity -> Portfolio and Portfolio -> Funds', async () => {
    setupViewModel();
    window.location.hash = '#/markets?view=equity';
    render(<MarketPage />);

    const openBtn = screen.getByRole('button', { name: 'View in Portfolio' });
    fireEvent.click(openBtn);
    expect(window.location.hash).toBe('#/markets?view=portfolio&key=NSE%3ARELIANCE');
    expect(screen.getByRole('dialog', { name: 'Record Transaction' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'Load Demo Sample (Stocks & MF)' }));
    const fundBadge = screen.getByRole('button', { name: 'FUND:122639' });
    fireEvent.click(fundBadge);
    expect(window.location.hash).toBe('#/markets?view=funds&key=FUND%3A122639');
    expect(await screen.findByText('FUND:122639')).toBeTruthy();
  });
});
