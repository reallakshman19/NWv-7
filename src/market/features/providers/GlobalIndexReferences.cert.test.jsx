// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { GlobalIndexReferences } from './GlobalIndexReferences.jsx';

afterEach(cleanup);

it('keeps official worldwide references available and embeds exact Asia-Pacific symbols on request', () => {
  const { container } = render(<GlobalIndexReferences />);
  expect(screen.getByRole('link', { name: /S&P Dow Jones Indices/i }).href).toContain('/equity/sp-500/');
  expect(screen.getByRole('link', { name: /Nasdaq/i }).href).toContain('/Index/Overview/COMP');
  expect(screen.getByRole('link', { name: /London Stock Exchange/i }).href).toContain('/indices/ftse-100');
  expect(container.querySelector('iframe')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: /load Asia-Pacific quotes/i }));
  const frame = screen.getByTitle('Nikkei 225 and Hang Seng Index from TradingView');
  const wrapper = decodeURIComponent(frame.src);
  expect(wrapper).toContain('INDEX:NKY');
  expect(wrapper).toContain('INDEX:HSI');
  expect(wrapper).not.toContain('FOREXCOM:');
  expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer');
  expect(screen.getByText(/Hang Seng values are end-of-day/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /hide Asia-Pacific quotes/i }));
  expect(container.querySelector('iframe')).toBeNull();
  expect(screen.getByRole('link', { name: /Hang Seng Indexes/i }).href).toContain('seriesCode=hsi');
});

it('omits links and provider symbols whose exact indices already have a native row', () => {
  render(<GlobalIndexReferences omitIndexIds={['index:US:SP500', 'index:JP:NIKKEI225']} />);
  expect(screen.queryByText('S&P 500')).toBeNull();
  expect(screen.queryByText('Nikkei 225')).toBeNull();
  expect(screen.getByText('Nasdaq Composite')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /load Asia-Pacific quotes/i }));
  const frame = screen.getByTitle('Hang Seng Index from TradingView');
  expect(decodeURIComponent(frame.src)).toContain('INDEX:HSI');
  expect(decodeURIComponent(frame.src)).not.toContain('INDEX:NKY');
});
