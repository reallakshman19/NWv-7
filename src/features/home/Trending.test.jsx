// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { moreGroups } from '../../config/morePage.js';
import { APP_NAV_ITEMS } from '../../config/navigation.js';
import Trending from './Trending.jsx';

afterEach(cleanup);

const topic = (id, label, more = {}) => ({ id, label, title: `Headline ${id}`, summary: `Summary ${id}`, publishers: 3, latestAt: Date.now() - 3_600_000, image: '',
  reports: [{ title: `Headline ${id}`, url: `https://a.example/${id}`, source: 'BBC', at: Date.now() }, { title: `Other ${id}`, url: `https://b.example/${id}`, source: 'NDTV', at: Date.now() }], ...more });
const show = topics => render(<MemoryRouter><Trending topics={topics} first={2} /></MemoryRouter>);

it('says what each topic is about, and opens its reports with a tap', () => {
  show([topic('one', 'Sheikh Hasina'), topic('two', 'Mekedatu dam')]);
  const row = screen.getByRole('button', { name: /Sheikh Hasina/ });
  expect(row.textContent).toContain('Headline one'); expect(row.textContent).toContain('3 sources'); expect(row.textContent).toContain('1h ago');
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  fireEvent.click(row);
  expect(row.getAttribute('aria-expanded')).toBe('true'); expect(screen.getByText('Summary one')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Other one' }).href).toBe('https://b.example/one');
  expect(screen.getByRole('link', { name: 'Follow: Sheikh Hasina' }).getAttribute('href')).toBe('/following?follow=Sheikh%20Hasina');
  fireEvent.click(screen.getByRole('button', { name: /Mekedatu dam/ }));
  expect(row.getAttribute('aria-expanded')).toBe('false'); expect(screen.queryByText('Summary one')).toBeNull(); expect(screen.getByText('Summary two')).toBeTruthy();
});

it('shows the first topics, all of them on request, and a headline where no short name fits', () => {
  show([topic('one', 'A'), topic('two', ''), topic('three', 'C')]);
  const list = screen.getByRole('list');
  expect(within(list).getAllByRole('button')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Show all 3' })); expect(within(list).getAllByRole('button')).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: /Headline two/ }));
  expect(screen.getByRole('link', { name: 'Follow: Headline two' }).getAttribute('href')).toBe('/following?follow=Headline%20two&type=story');
});

it('lists on More only what the menu does not have, without switched-off Hub categories', () => {
  const items = moreGroups({}).flatMap(group => group.items);
  for (const entry of APP_NAV_ITEMS) expect(items.some(item => item.to === entry.path || item.label === entry.label), entry.label).toBe(false);
  expect(items.some(item => item.to === '/tech-social?c=gaming')).toBe(true);
  expect(moreGroups({ hub: { hidden: ['gaming'] } }).flatMap(group => group.items).some(item => item.hub === 'gaming')).toBe(false);
});
