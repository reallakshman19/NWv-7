// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import plannerStorage from './plannerStorage.js';

const KEY = 'upAhead_planner', REMOVED = 'upAhead_planner_removed_v1';
const event = { title: 'Concert', id: 'c1', savedPlanId: 'c1', category: 'events', eventDateKey: '2026-12-24', planDate: '2026-12-24',
  link: 'https://example.org/c1', planUpdatedAt: '2026-12-01T00:00:00.000Z' };
const read = () => JSON.parse(localStorage.getItem(KEY) || '{}');
const seed = plan => localStorage.setItem(KEY, JSON.stringify(plan));

beforeEach(() => { localStorage.clear(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe('Edit and move a saved item', () => {
  it('saves only the fields a user owns and keeps the listed event date', () => {
    seed({ '2026-12-24': [event] });
    const result = plannerStorage.updateItem('2026-12-24', 'c1', { note: 'Take tickets', plannerTime: '18:00', eventDateKey: '2030-01-01', category: 'x' });
    expect(result.ok).toBe(true);
    expect(read()['2026-12-24'][0]).toMatchObject({ title: 'Concert', note: 'Take tickets', plannerTime: '18:00', eventDateKey: '2026-12-24', category: 'events' });
    plannerStorage.updateItem('2026-12-24', 'c1', { note: '', plannerTime: null });
    expect(read()['2026-12-24'][0]).not.toHaveProperty('note');
    expect(read()['2026-12-24'][0]).not.toHaveProperty('plannerTime');
  });

  it('moves in one step, remembers the first day and can be undone', () => {
    seed({ '2026-12-24': [event] });
    const moved = plannerStorage.updateItem('2026-12-24', 'c1', {}, '2026-12-26');
    expect(Object.keys(read())).toEqual(['2026-12-26']);
    expect(read()['2026-12-26'][0]).toMatchObject({ planDate: '2026-12-26', plannerDayChosen: true, plannerFirstDate: '2026-12-24', eventDateKey: '2026-12-24' });
    const again = plannerStorage.updateItem('2026-12-26', 'c1', {}, '2026-12-27');
    expect(again.item.plannerFirstDate).toBe('2026-12-24');
    plannerStorage.revertItem('2026-12-27', 'c1', again.previous);
    expect(plannerStorage.revertItem('2026-12-26', 'c1', moved.previous).ok).toBe(true);
    expect(Object.keys(read())).toEqual(['2026-12-24']);
    expect(read()['2026-12-24'][0]).not.toHaveProperty('plannerDayChosen');
  });

  it('refuses a bad day, an empty title, an unknown item and an ambiguous one without changing anything', () => {
    seed({ '2026-12-24': [event, { ...event, savedPlanId: 'x1', id: 'x1', hiddenKey: 'same', title: 'A' }, { ...event, savedPlanId: 'x2', id: 'x2', hiddenKey: 'same', title: 'B', link: 'https://example.org/b' }] });
    const before = localStorage.getItem(KEY);
    expect(plannerStorage.updateItem('2026-12-24', 'c1', {}, '2026-02-30').reason).toBe('invalid-date');
    expect(plannerStorage.updateItem('2026-12-24', 'c1', { title: '  ' }).reason).toBe('invalid-item');
    expect(plannerStorage.updateItem('2026-12-24', 'nope', { note: 'x' }).reason).toBe('not-found');
    expect(plannerStorage.updateItem('2026-12-24', 'same', { note: 'x' }).reason).toBe('ambiguous-id');
    expect(localStorage.getItem(KEY)).toBe(before);
  });

  it('puts the removal markers back when storage is full', () => {
    seed({ '2026-12-24': [event] });
    const before = [localStorage.getItem(KEY), localStorage.getItem(REMOVED)];
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function set(key, value) {
      if (key === KEY) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, key, value);
    });
    expect(plannerStorage.updateItem('2026-12-24', 'c1', {}, '2026-12-26').ok).toBe(false);
    expect([localStorage.getItem(KEY), localStorage.getItem(REMOVED)]).toEqual(before);
  });
});

describe('Import a plan', () => {
  const other = { title: 'Dentist', id: 'm1', savedPlanId: 'm1', category: 'personal', eventDateKey: null, planDate: '2026-12-25', planUpdatedAt: '2026-12-10T00:00:00.000Z' };

  it('previews without writing, then adds, skips what is here and undoes', () => {
    seed({ '2026-12-24': [event] });
    const before = localStorage.getItem(KEY);
    const incoming = { '2026-12-24': [event], '2026-12-25': [other] };
    expect(plannerStorage.previewImport(incoming)).toMatchObject({ ok: true, same: 1, added: [{ date: '2026-12-25' }], updated: [] });
    expect(localStorage.getItem(KEY)).toBe(before);
    const result = plannerStorage.importPlan(incoming);
    expect(read()['2026-12-25']).toHaveLength(1);
    expect(plannerStorage.importPlan(incoming).added).toEqual([]);
    expect(plannerStorage.undoImport(result)).toEqual({ ok: true, kept: 0 });
    expect(read()).toEqual(JSON.parse(before));
  });

  it('follows an item moved on the other device, and keeps the newer local copy', () => {
    seed({ '2026-12-24': [event] });
    const moved = { ...event, planDate: '2026-12-27', plannerDayChosen: true, planUpdatedAt: '2026-12-12T00:00:00.000Z' };
    const result = plannerStorage.importPlan({ '2026-12-27': [moved] });
    expect(result.updated).toHaveLength(1);
    expect(Object.keys(read())).toEqual(['2026-12-27']);
    plannerStorage.undoImport(result);
    expect(Object.keys(read())).toEqual(['2026-12-24']);
    expect(plannerStorage.importPlan({ '2026-12-24': [{ ...event, note: 'older', planUpdatedAt: '2026-11-01T00:00:00.000Z' }] })).toMatchObject({ same: 1, updated: [] });
    expect(read()['2026-12-24'][0]).not.toHaveProperty('note');
  });

  it('does not undo an item the user changed after the import', () => {
    const result = plannerStorage.importPlan({ '2026-12-25': [other] });
    plannerStorage.updateItem('2026-12-25', 'm1', { note: 'mine' });
    expect(plannerStorage.undoImport(result)).toEqual({ ok: true, kept: 1 });
    expect(read()['2026-12-25'][0].note).toBe('mine');
  });
});

it('hides and restores suggestions, one or many', () => {
  expect(plannerStorage.addToBlacklist(['a', 'b', 'a']).ok).toBe(true);
  expect(plannerStorage.addToBlacklist('a')).toMatchObject({ ok: true, skipped: true });
  expect([...plannerStorage.getBlacklist()].sort()).toEqual(['a', 'b']);
  expect(plannerStorage.removeFromBlacklist('a').ok).toBe(true);
  expect([...plannerStorage.getBlacklist()]).toEqual(['b']);
});
