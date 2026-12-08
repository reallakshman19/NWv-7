// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import FetchModeToggle from './FetchModeToggle.jsx';
import { getFetchMode, getPreferredFetchMode, setFetchMode } from '../utils/fetchMode.js';
import { publishSectionsDataSourceStatus } from '../utils/sectionsDataSource.js';

afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    publishSectionsDataSourceStatus(null);
    localStorage.clear();
});

it('shows Cloudflare failover as Live, returns to Hybrid after recovery, and preserves the saved mode', () => {
    vi.stubEnv('VITE_SECTIONS_AUTHORITY', 'cloudflare');
    vi.stubEnv('VITE_SECTIONS_AUTHORITY_URL', 'https://example.com/preview/sections/latest');
    render(<FetchModeToggle />);
    const hybrid = screen.getByRole('button', { name: 'Hybrid' });
    const live = screen.getByRole('button', { name: 'Live' });
    expect(hybrid.getAttribute('aria-pressed')).toBe('true');
    expect(hybrid.querySelector('.fmt-active-icon')).not.toBeNull();
    expect(live.querySelector('.fmt-active-icon')).toBeNull();
    const requested = 'cloudflare_preview';
    act(() => publishSectionsDataSourceStatus({ requested, effective: 'github_static', fallback: true }));
    expect(screen.getByRole('status', { name: /Cloudflare Sections unavailable/ })).toBeTruthy();
    expect(live.getAttribute('aria-pressed')).toBe('true');
    expect(live.querySelector('.fmt-active-icon')).not.toBeNull();
    expect(hybrid.querySelector('.fmt-active-icon')).toBeNull();
    expect(getFetchMode()).toBe('live');
    expect(getPreferredFetchMode()).toBe('hybrid');
    act(() => publishSectionsDataSourceStatus({ requested, effective: 'unavailable', failed: true }));
    expect(screen.getByRole('status', { name: /Cloudflare Sections unavailable/ })).toBeTruthy();
    act(() => publishSectionsDataSourceStatus({ requested, effective: requested }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(hybrid.getAttribute('aria-pressed')).toBe('true');
    expect(hybrid.querySelector('.fmt-active-icon')).not.toBeNull();
    expect(live.querySelector('.fmt-active-icon')).toBeNull();
});

it('does not treat an explicit GitHub selection as a Cloudflare failure', () => {
    vi.stubEnv('VITE_SECTIONS_AUTHORITY', 'github');
    setFetchMode('live');
    publishSectionsDataSourceStatus({ requested: 'github_static', effective: 'unavailable', failed: true });
    render(<FetchModeToggle />);
    expect(screen.queryByRole('status')).toBeNull();
    const live = screen.getByRole('button', { name: 'Live' });
    expect(live.getAttribute('aria-pressed')).toBe('true');
    expect(live.querySelector('.fmt-active-icon')).not.toBeNull();
});
