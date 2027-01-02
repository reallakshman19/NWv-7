// @vitest-environment jsdom
import React from 'react';
globalThis.React = React;
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { healthVisibility } from '../data/observability/visibilityPreference.js';
import { moreGroups } from '../config/morePage.js';
import DataStateBoundary from './DataStateBoundary.jsx';
import FetchModeToggle from './FetchModeToggle.jsx';
import SectionHealthBadge from './SectionHealthBadge.jsx';
import GradeBadge from './audit/GradeBadge.jsx';

const audit = { gates: [{ id: 'a', status: 'PASS' }], grade: 'A' };
const envelope = { data: { a: 1 }, ok: true, freshness: 'stale', source: 'snapshot' };
const open = () => render(<MemoryRouter>
  <FetchModeToggle /><SectionHealthBadge /><GradeBadge audit={audit} position="inline" />
  <DataStateBoundary envelope={envelope} label="News" showMeta showBanner><p>Story</p></DataStateBoundary>
</MemoryRouter>);

describe('maintenance controls', () => {
  beforeEach(() => healthVisibility.set(true));
  afterEach(() => { cleanup(); healthVisibility.set(true); });

  it('leave the page for readers, and come back with the switch', () => {
    const { container } = open();
    const seen = () => [screen.queryByText('Hybrid'), container.querySelector('.section-health-badge'), container.querySelector('.grade-badge, [data-grade-badge]'), screen.queryByText('Detailed data status')];
    expect(seen().every(Boolean)).toBe(true);
    act(() => healthVisibility.set(false));
    expect(seen()).toEqual([null, null, null, null]);
    expect(screen.getByText('Story')).toBeTruthy();
    act(() => healthVisibility.set(true));
    expect(seen().every(Boolean)).toBe(true);
  });

  it('still tell a reader that the news is old', () => {
    act(() => healthVisibility.set(false));
    const { container } = open();
    expect(container.querySelector('[data-testid="data-state-boundary"]').textContent).not.toBe('Story');
  });

  it('take Data health off the More page', () => {
    const links = on => moreGroups({}, on).flatMap(group => group.items).map(item => item.to);
    expect(links(true)).toContain('/data-health');
    expect(links(false)).not.toContain('/data-health');
    expect(links(false)).toContain('/settings?section=sources');
  });
});
