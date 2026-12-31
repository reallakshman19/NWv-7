// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import PlaceBar from './PlaceBar.jsx';

afterEach(cleanup);
let saved;
function Harness({ tab, start = { locations: ['Chennai', 'Muscat'] } }) {
  const [value, setValue] = useState(start);
  return <PlaceBar tab={tab} upAhead={value} onChange={next => { saved = next; setValue(next); }} />;
}
const press = name => fireEvent.click(screen.getByRole('button', { name }));

it('gives one tab its own cities and can return to the main ones', () => {
  render(<Harness tab="events" />);
  press('Change cities');
  expect(screen.queryByRole('searchbox')).toBeNull();
  press('Choose for Events only');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bombay' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /^Mumbai/ }));
  expect(saved).toEqual({ locations: ['Chennai', 'Muscat'], tabs: { events: ['Chennai', 'Muscat', 'Mumbai'] } });
  press('Use my main cities');
  expect(saved.tabs).toEqual({});
});

it('lists all 51 cities, finds them by state and keeps at least one', () => {
  render(<Harness tab={null} start={{ locations: ['Chennai', 'Old Town'] }} />);
  press('Change cities');
  expect(screen.getAllByRole('checkbox')).toHaveLength(52);
  fireEvent.click(screen.getByRole('checkbox', { name: /^Old Town/ }));
  expect(saved.locations).toEqual(['Chennai']);
  expect(screen.getByRole('checkbox', { name: /^Chennai/ }).disabled).toBe(true);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'kerala' } });
  expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(1);
  expect(screen.queryByRole('checkbox', { name: /^Chennai/ })).toBeNull();
});

it('names the cities a tab has no source for', () => {
  render(<Harness tab="releases" start={{ locations: ['Chennai', 'Muscat'] }} />);
  expect(screen.getByText('No local source yet: Muscat')).toBeTruthy();
});

it('offers the UAE cities on the Offers tab only', () => {
  render(<Harness tab="offers" start={{ locations: ['Muscat'], tabs: { offers: ['Muscat'] } }} />);
  expect(screen.queryByText(/No local source yet/)).toBeNull();
  press('Change cities');
  fireEvent.click(screen.getByRole('checkbox', { name: /^Dubai/ }));
  expect(saved.tabs.offers).toEqual(['Muscat', 'Dubai']);
  // A chosen city is listed once.
  expect(screen.getAllByRole('checkbox', { name: /^Dubai/ })).toHaveLength(1);
  expect(screen.getAllByRole('checkbox')).toHaveLength(56);
});
