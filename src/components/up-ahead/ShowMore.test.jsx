// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useShowMore } from './ShowMore.jsx';

afterEach(cleanup);
function List({ total, ...options }) {
  const { list, shown, buttons } = useShowMore(total, options.pageSize, options);
  return <><div ref={list}>{Array.from({ length: total }, (_, i) => i).slice(0, shown).map(i => <p key={i}><button type="button">card {i + 1}</button></p>)}</div>{buttons}</>;
}
const cards = () => screen.queryAllByText(/^card/).length;
const button = name => screen.queryByRole('button', { name });

describe('Show more', () => {
  it('adds a page at a time, moves on to the first added card and folds back', () => {
    render(<List total={23} pageSize={10} />);
    expect(cards()).toBe(10);
    fireEvent.click(button('Show more (13)'));
    expect(cards()).toBe(20);
    expect(document.activeElement.textContent).toBe('card 11');
    fireEvent.click(button('Show more (3)'));
    expect(cards()).toBe(23);
    expect(button(/^Show more/)).toBeNull();
    fireEvent.click(button('Show fewer'));
    expect(cards()).toBe(10);
  });
  it('never folds away the rows that must stay visible', () => {
    render(<List total={12} pageSize={6} atLeast={9} />);
    expect(cards()).toBe(9);
    fireEvent.click(button('Show more (3)'));
    expect(cards()).toBe(12);
  });
  it('shows no button for a short list or without a page size', () => {
    render(<List total={6} pageSize={6} />);
    expect(button(/^Show/)).toBeNull();
    cleanup();
    render(<List total={60} />);
    expect(cards()).toBe(60);
    expect(button(/^Show/)).toBeNull();
  });
});
