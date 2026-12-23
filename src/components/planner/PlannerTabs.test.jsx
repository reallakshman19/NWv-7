// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import PlannerTabs from './PlannerTabs.jsx';
import PlannerIdeas from './PlannerIdeas.jsx';
import { filterPlannerIdeas } from '../../services/plannerIdeas.js';

afterEach(cleanup);

const idea = (id, category, planDate) => ({ id, title: `Idea ${id}`, category, planDate });
const ideas = [idea('a', 'event', '2026-12-24'), idea('b', 'movies', '2026-12-24'), idea('c', 'sports', '2026-12-25'), idea('d', 'something', '2026-12-25')];

it('counts the types and offers only choices that show something', () => {
  const all = filterPlannerIdeas(ideas);
  expect(all.types.map(row => [row.label, row.count])).toEqual([['Events', 2], ['Releases', 1], ['Other', 1]]);
  expect(all.days).toEqual(['2026-12-24', '2026-12-25']);
  expect(filterPlannerIdeas(ideas, { type: 'events', day: '2026-12-25' }).items.map(item => item.id)).toEqual(['c']);
  // A choice that is gone, such as yesterday, must not hide everything.
  expect(filterPlannerIdeas(ideas, { type: 'offers', day: '2026-12-01' }).items).toHaveLength(4);
});

it('moves between the tabs with the arrow keys', () => {
  function Example() {
    const [active, setActive] = useState('week');
    return <PlannerTabs active={active} onSelect={setActive} tabs={[{ id: 'week', label: 'Week', count: 1 }, { id: 'ideas', label: 'Ideas', count: 4 }]} />;
  }
  render(<Example />);
  const [week, second] = screen.getAllByRole('tab');
  fireEvent.keyDown(week, { key: 'ArrowRight' });
  expect(second.getAttribute('aria-selected')).toBe('true');
  expect(document.activeElement).toBe(second);
  fireEvent.keyDown(second, { key: 'ArrowRight' });
  expect(week.getAttribute('aria-selected')).toBe('true');
});

it('lists ideas under their day and says when a choice has none', () => {
  function Example() {
    const [filter, setFilter] = useState({ type: 'all', day: 'all' });
    return <PlannerIdeas items={ideas} filter={filter} onFilter={setFilter} onPlan={() => {}} />;
  }
  render(<Example />);
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: /Releases/ }));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '2026-12-25' } });
  fireEvent.click(screen.getByRole('button', { name: 'Show all ideas' }));
  expect(screen.getByText('Idea d')).toBeTruthy();
});
