// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SettingsProvider, useSettings } from './SettingsContext.jsx';
import { addFollowedTopic, getSettings, removeFollowedTopic, saveSettings } from '../utils/storage.js';
import { needsGlobalSections } from '../features/home/newsDemand.js';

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


it('refreshes same-tab Sections demand immediately when the first or last topic changes', () => {
    expect(saveSettings({ ...getSettings(), uiMode: 'timeline', homeExecution: 'on-demand', followedTopics: [] })).toBe(true);
    const { result } = renderHook(() => useSettings(), { wrapper: SettingsProvider });
    const before = result.current.settingsVersion;
    const demandsSections = () => needsGlobalSections('/', result.current.settings);
    expect(demandsSections()).toBe(false);
    let added;
    act(() => { added = addFollowedTopic({ query: 'Chennai water supply' }); });
    expect(added.ok).toBe(true);
    expect(demandsSections()).toBe(true);
    expect(result.current.settingsVersion).toBe(before);
    act(() => { expect(removeFollowedTopic(added.topic.id).ok).toBe(true); });
    expect(demandsSections()).toBe(false);
    expect(result.current.settingsVersion).toBe(before);
});

it('does not activate the background acquisition when adding a topic cannot be saved', () => {
    expect(saveSettings({ ...getSettings(), uiMode: 'newspaper', homeExecution: 'on-demand', followedTopics: [] })).toBe(true);
    const { result } = renderHook(() => useSettings(), { wrapper: SettingsProvider });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('quota exceeded'); });
    let added;
    act(() => { added = addFollowedTopic({ query: 'Trichy weather' }); });
    expect(added.ok).toBe(false);
    expect(needsGlobalSections('/', result.current.settings)).toBe(false);
});
