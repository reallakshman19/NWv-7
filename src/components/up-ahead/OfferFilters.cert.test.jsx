/** @vitest-environment jsdom */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import OfferFilters, { OfferDirectory } from './OfferFilters.jsx';
import { ALL_OFFERS } from '../../services/offerFilters.js';

afterEach(cleanup);
const now = Date.parse('2026-12-31T08:00:00Z');
const links = () => screen.getAllByRole('link').map(link => link.textContent.replace(' ↗', ''));

describe('offer filters', () => {
  it('resets the store and category when the type changes', () => {
    const onChange = vi.fn();
    render(<OfferFilters filters={{ type: 'style', store: 'croma', category: 'fashion' }} locations={['Mumbai']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Food' }));
    expect(onChange).toHaveBeenLastCalledWith({ type: 'food', store: 'all', category: 'all' });
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onChange).toHaveBeenLastCalledWith(ALL_OFFERS);
  });

  it('calls the store list "Airline or site" for travel', () => {
    render(<OfferFilters filters={{ ...ALL_OFFERS, type: 'travel' }} locations={['Muscat']} onChange={() => {}} />);
    expect(screen.getByLabelText('Airline or site').textContent).toContain('SalamAir');
    expect(screen.queryByLabelText('Category')).toBeNull();
  });

  it('keeps a saved store visible when the chosen cities no longer have it', () => {
    render(<OfferFilters filters={{ ...ALL_OFFERS, store: 'croma' }} locations={['Muscat']} onChange={() => {}} />);
    expect(screen.getByLabelText('Store').selectedOptions[0].textContent).toBe('Not in your cities');
  });

  it('offers only types that have in-store offers on the Offline list', () => {
    render(<OfferFilters filters={ALL_OFFERS} locations={['Chennai', 'Muscat']} channel="offline" onChange={() => {}} />);
    expect(screen.getAllByRole('button').map(node => node.textContent)).toEqual(['Filters', 'All types', 'Stores', 'Electronics & fashion']);
    expect(screen.queryByLabelText('Category')).toBeNull();
    const stores = screen.getByLabelText('Store').textContent;
    expect(stores).toContain('City Centre Muscat');
    expect(stores).toContain('LuLu Oman');
    expect(stores).not.toMatch(/SalamAir|Swiggy/);
  });

  it('says that food has links only', () => {
    render(<OfferDirectory filters={{ ...ALL_OFFERS, type: 'food' }} locations={['Mumbai']} now={now} />);
    expect(screen.getByText(/No verified food offers feed is available yet/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Swiggy/ }).getAttribute('href')).toBe('https://www.swiggy.com/');
  });

  it('groups the airlines of the city and warns about one that is not flying', () => {
    render(<OfferDirectory filters={{ ...ALL_OFFERS, type: 'travel' }} locations={['Trichy']} now={now} />);
    expect(screen.getAllByRole('heading', { level: 4 }).map(node => node.textContent))
      .toEqual(['Indian airlines', 'Gulf airlines', 'Other airlines from your cities', 'Travel sites']);
    expect(links()).toEqual(expect.arrayContaining(['Batik Air', 'Air Arabia', 'ixigo']));
    expect(links()).not.toContain('Lufthansa');
    expect(screen.getByText(/suspended until 21 January 2027/).textContent).toMatch(/^SpiceJet:/);
  });

  it('names airlines without an offers page as text, not as a link', () => {
    render(<OfferDirectory filters={{ ...ALL_OFFERS, type: 'travel' }} locations={['Muscat']} now={now} />);
    expect(screen.getByText(/no offers page found/).textContent).toContain('AirSial');
    expect(links()).not.toContain('AirSial');
  });

  it('puts malls first in store, closest to the area on top, and leaves airlines out', () => {
    render(<OfferDirectory filters={{ ...ALL_OFFERS, area: '600042' }} locations={['Chennai', 'Muscat']} channel="offline" now={now} />);
    expect(links()[0]).toBe('Phoenix Marketcity Chennai · In this area');
    expect(screen.getAllByRole('heading', { level: 5 }).map(node => node.textContent)).toEqual(['Chennai', 'Muscat']);
    expect(links()).not.toContain('IndiGo');
  });

  it('saves an area on Enter or when it is chosen, and only offers it where malls have areas', () => {
    const onChange = vi.fn();
    const view = render(<OfferFilters filters={ALL_OFFERS} locations={['Muscat']} onChange={onChange} />);
    const field = screen.getByLabelText('Area or postal code');
    fireEvent.change(field, { target: { value: '133' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('Closest to Al Ghubrah and Al Khuwair first.');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith({ ...ALL_OFFERS, area: '133' });
    fireEvent.change(field, { target: { value: 'Ghala' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...ALL_OFFERS, area: 'Ghala' });
    view.rerender(<OfferFilters filters={{ ...ALL_OFFERS, area: '133' }} locations={['Muscat']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onChange).toHaveBeenLastCalledWith(ALL_OFFERS);
    view.rerender(<OfferFilters filters={ALL_OFFERS} locations={['Muscat']} onChange={onChange} />);
    expect(screen.getByLabelText('Area or postal code').value).toBe('');
    view.rerender(<OfferFilters filters={ALL_OFFERS} locations={['Trichy']} onChange={onChange} />);
    expect(screen.queryByLabelText('Area or postal code')).toBeNull();
  });
});
