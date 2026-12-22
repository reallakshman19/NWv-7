// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import PlannableCard from './PlannableCard.jsx';
import PlanButton from './PlanButton.jsx';
import PlanChoiceSheet from './PlanChoiceSheet.jsx';
import { PlanActionsContext, defaultPlanDay } from './planActions.js';

const NOW = new Date('2026-12-22T08:00:00Z');
const dated = { title: 'Concert', eventDateKey: '2026-12-24', link: 'https://example.org/c' };
const undated = { title: 'Notice', eventDateKey: null };
const onAddToPlan = vi.fn(() => ({ ok: true }));
const openMenu = vi.fn();
const show = (item, { planned = false } = {}) => {
  render(<PlanActionsContext.Provider value={{ isPlanned: () => planned, openMenu }}>
    <PlannableCard item={item} onAddToPlan={onAddToPlan} className="card"><a href="https://example.org/c">{item.title}</a></PlannableCard>
  </PlanActionsContext.Provider>);
  return document.querySelector('.nw-swipe-card');
};
const swipe = (node, dx, dy = 0, { type = 'touch', x = 150, end = 'pointerUp' } = {}) => {
  const at = (cx, cy) => ({ pointerId: 1, pointerType: type, isPrimary: true, clientX: cx, clientY: cy, bubbles: true });
  fireEvent.pointerDown(node, at(x, 200));
  for (let i = 1; i <= 4; i++) fireEvent.pointerMove(node, at(x + dx * i / 4, 200 + dy * i / 4));
  fireEvent[end](node, at(x + dx, 200 + dy));
};

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); onAddToPlan.mockClear(); openMenu.mockClear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Gestures on an idea card', () => {
  it('plans on a full swipe right only', () => {
    const card = show(dated);
    swipe(card, 40); swipe(card, -140); swipe(card, 30, 160); swipe(card, 140, 0, { type: 'mouse' });
    swipe(card, 140, 0, { x: 5 }); swipe(card, 140, 0, { end: 'pointerCancel' });
    expect(onAddToPlan).not.toHaveBeenCalled();
    swipe(card, 140);
    expect(onAddToPlan).toHaveBeenCalledExactlyOnceWith(dated, '2026-12-24');
    expect(card.style.transform).toBe('');
  });

  it('asks for a day when the item has none', () => {
    swipe(show(undated), 140);
    expect(onAddToPlan).not.toHaveBeenCalled();
    expect(openMenu).toHaveBeenCalledWith(undated);
  });

  it('opens the menu on a long press and does not follow the link under the finger', () => {
    const card = show(dated);
    fireEvent.pointerDown(card, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: 150, clientY: 200 });
    act(() => vi.advanceTimersByTime(460));
    expect(openMenu).toHaveBeenCalledOnce();
    expect(fireEvent.click(screen.getByRole('link'))).toBe(false);
    vi.advanceTimersByTime(800);
    expect(fireEvent.click(screen.getByRole('link'))).toBe(true);
  });

  it('does not plan the same item twice', () => {
    swipe(show(dated, { planned: true }), 140);
    expect(onAddToPlan).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '✓ Saved' }).disabled).toBe(true);
  });
});

describe('Buttons do everything a gesture does', () => {
  it('plans, opens the menu and reports a failure on the button', async () => {
    show(dated);
    fireEvent.click(screen.getByRole('button', { name: 'More choices for Concert' }));
    expect(openMenu).toHaveBeenCalledWith(dated);
    onAddToPlan.mockReturnValueOnce({ ok: false, reason: 'storage' });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '+ Plan' })));
    expect(screen.getByRole('button', { name: 'Save failed' }).disabled).toBe(false);
  });

  it('checks the guard before saving', async () => {
    const onError = vi.fn();
    render(<PlanButton item={dated} onAddToPlan={onAddToPlan} guard={() => 'This price has expired.'} onError={onError} />);
    await act(async () => fireEvent.click(screen.getByRole('button')));
    expect(onAddToPlan).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith('This price has expired.');
  });

  it('chooses a day or dismisses from the sheet, and closes on Escape', () => {
    const onPickDay = vi.fn(), onDismiss = vi.fn(), onClose = vi.fn();
    render(<PlanChoiceSheet item={dated} onPickDay={onPickDay} onDismiss={onDismiss} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tomorrow' }));
    expect(onPickDay).toHaveBeenCalledWith(dated, '2026-12-23');
    fireEvent.click(screen.getByRole('button', { name: 'Not interested' }));
    expect(onDismiss).toHaveBeenCalledWith(dated);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

it('has no default day for a past or undated item', () => {
  expect(defaultPlanDay(dated)).toBe('2026-12-24');
  expect(defaultPlanDay(undated)).toBeNull();
  expect(defaultPlanDay({ title: 'Past', eventDateKey: '2026-12-01' })).toBeNull();
});
