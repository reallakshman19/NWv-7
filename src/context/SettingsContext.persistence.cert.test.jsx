// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SettingsProvider, useSettings } from './SettingsContext.jsx';
import { getSettings, saveSettings } from '../utils/storage.js';

vi.mock('../runtime/runtimeCapabilities.js', () => ({
    getRuntimeCapabilities: () => ({ allowRemoteSettingsSync: false }),
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

it('keeps the saved preference and version when storage rejects a settings change', () => {
    localStorage.clear();
    const { result } = renderHook(() => useSettings(), { wrapper: SettingsProvider });
    const previousTheme = result.current.settings.theme;
    const previousVersion = result.current.settingsVersion;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('quota exceeded'); });
    let saved;
    act(() => { saved = result.current.updateSettings({ theme: 'light' }); });
    expect(saved).toBe(false);
    expect(result.current.settings.theme).toBe(previousTheme);
    expect(result.current.settingsVersion).toBe(previousVersion);
    expect(result.current.settingsError).toContain('Storage is full or unavailable');
});

it('syncs a selection from another tab without invalidating news, but still invalidates on a data settings change', () => {
    const defaults = getSettings();
    expect(saveSettings({ ...defaults, weather: { ...defaults.weather, activeCity: 'chennai' } })).toBe(true);
    const { result } = renderHook(() => useSettings(), { wrapper: SettingsProvider });
    const previousVersion = result.current.settingsVersion;
    const next = { ...getSettings(), weather: { ...getSettings().weather, activeCity: 'muscat' } };
    act(() => {
        saveSettings(next);
        window.dispatchEvent(new StorageEvent('storage', { key: 'dailyEventAI_settings' }));
    });
    expect(result.current.settings.weather.activeCity).toBe('muscat');
    expect(result.current.settingsVersion).toBe(previousVersion);
    act(() => result.current.updateSettings({ ...next, customSortTopStories: !next.customSortTopStories }));
    expect(result.current.settingsVersion).toBe(previousVersion + 1);
});

it('does not mistake a city switch following topic/read writes for a feed settings change', () => {
    const defaults = getSettings();
    expect(saveSettings({ ...defaults, weather: { ...defaults.weather, activeCity: 'chennai' } })).toBe(true);
    const { result } = renderHook(() => useSettings(), { wrapper: SettingsProvider });
    const previousVersion = result.current.settingsVersion;
    const withFollowing = {
        ...getSettings(),
        followedTopics: [{ id: 'tcs', query: 'TCS' }],
        readingHistory: [{ id: 'article', title: 'Article' }],
    };
    expect(saveSettings(withFollowing)).toBe(true);
    act(() => result.current.updateSettings({ ...getSettings(), weather: { ...getSettings().weather, activeCity: 'muscat' } }));
    expect(result.current.settings.weather.activeCity).toBe('muscat');
    expect(result.current.settings.followedTopics).toEqual(withFollowing.followedTopics);
    expect(result.current.settingsVersion).toBe(previousVersion);
    act(() => result.current.updateSettings({ ...getSettings(), customSortTopStories: !getSettings().customSortTopStories }));
    expect(result.current.settingsVersion).toBe(previousVersion + 1);
});

it('changes home mode and mode-specific preferences without invalidating the global news dataset', () => {
    expect(saveSettings(getSettings())).toBe(true);
    const { result } = renderHook(() => useSettings(), { wrapper: SettingsProvider });
    const version = result.current.settingsVersion;
    act(() => result.current.updateSettings({ ...getSettings(), uiMode: 'timeline', timeline: { hours: 48, limit: 80 } }));
    expect(result.current.settings.uiMode).toBe('timeline');
    expect(result.current.settings.timeline.hours).toBe(48);
    expect(result.current.settingsVersion).toBe(version);
    act(() => result.current.updateSettings({ ...getSettings(), uiMode: 'newspaper', newspaper: { ...getSettings().newspaper, headlinesCount: 7 } }));
    expect(result.current.settings.newspaper.headlinesCount).toBe(7);
    expect(result.current.settingsVersion).toBe(version);
});
