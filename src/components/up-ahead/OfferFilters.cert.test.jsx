/** @vitest-environment jsdom */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import OfferFilters, { OfferDirectory } from './OfferFilters.jsx';
import { ALL_OFFERS } from '../../services/offerFilters.js';

afterEach(cleanup);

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

  it('says that food has links only', () => {
    render(<OfferDirectory filters={{ ...ALL_OFFERS, type: 'food' }} locations={['Mumbai']} />);
    expect(screen.getByText(/No verified food offers feed is available yet/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Swiggy/ }).getAttribute('href')).toBe('https://www.swiggy.com/');
  });
});
