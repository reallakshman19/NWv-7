// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AirlineOfferCards from './AirlineOfferCards.jsx';
import { airlineOffers } from '../../services/airlines.js';

afterEach(() => { cleanup(); vi.useRealTimers(); });
const now = Date.parse('2026-12-31T08:00:00Z');

it('says who offers what, until when, and when it was checked', async () => {
  vi.setSystemTime(now);
  const onAddToPlan = vi.fn(async () => ({ ok: true }));
  render(<AirlineOfferCards items={airlineOffers(['Mumbai'], now).slice(0, 3)} onAddToPlan={onAddToPlan} />);
  const [sale, premium, undated] = screen.getAllByRole('article').map(card => card.textContent);
  expect(sale).toMatch(/Riyadh Air.*Global Sale.*Up to 20% off.*Book by 3 January 2027.*Checked 31 December 2026/);
  expect(premium).toMatch(/Air India.*Book by 31 January 2027/);
  expect(undated).toMatch(/No end date given/);
  fireEvent.click(screen.getAllByRole('button', { name: '+ Plan today' })[0]);
  await waitFor(() => expect(onAddToPlan).toHaveBeenCalled());
  expect(onAddToPlan.mock.calls[0][0]).toMatchObject({ title: 'Riyadh Air: Global Sale', expiryAt: Date.parse('2027-01-03T21:00:00Z') });
});

it('shows nothing without offers', () => {
  const { container } = render(<AirlineOfferCards items={[]} />);
  expect(container.innerHTML).toBe('');
});
