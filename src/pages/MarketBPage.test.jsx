// @vitest-environment jsdom
/** The public Market(Desktop) page offers the download only where there is one. */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MarketBPage from './MarketBPage.jsx';

const LABEL = { id: '0123456789abcdef', built: '2026-12-24T10:00:00.000Z', file: 'market-desktop.zip', bytes: 6_950_820, sha256: 'x' };
const open = reply => { vi.stubGlobal('fetch', vi.fn(async () => reply())); return render(<MemoryRouter><MarketBPage /></MemoryRouter>); };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the Market(Desktop) page', () => {
  it('offers the download beside it', async () => {
    open(() => new Response(JSON.stringify(LABEL)));
    const link = await screen.findByRole('link', { name: 'Download for Windows, 7 MB' });
    expect([link.getAttribute('href'), link.getAttribute('download')]).toEqual(['market-desktop.zip?v=0123456789abcdef', 'market-desktop.zip']);
    expect(screen.getByText(/Version of 24 Dec 2026/)).toBeTruthy(); expect(fetch.mock.calls[0][0]).toBe('market-desktop.json');
  });
  it.each([['no file', () => new Response('', { status: 404 })], ['the page itself instead of a file', () => new Response('<!doctype html>')], ['another file', () => new Response(JSON.stringify({ ...LABEL, file: 'https://elsewhere.example/x.zip' }))], ['no network', () => { throw new TypeError('offline'); }]])('explains the folder on the PC with %s', async (_, reply) => {
    open(reply);
    expect(await screen.findByText(/start run_market_b\.bat/)).toBeTruthy(); expect(screen.queryByRole('link', { name: /Download/ })).toBe(null);
  });
});
