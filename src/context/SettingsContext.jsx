/* eslint-disable react-refresh/only-export-components */
import { tabPlaces } from '../services/upAheadTabPlaces.js';
import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { getSettings, saveSettings, fetchSettingsFromApi, acceptRemoteSettings } from '../utils/storage';
import { FOLLOWED_TOPICS_CHANGED } from '../utils/settingsEvents.js';
import { applyLanguage } from '../i18n/language.js';
import { getRuntimeCapabilities } from "../runtime/runtimeCapabilities.js";
import { STORAGE_WRITE_FAILURE_MESSAGE } from '../data/safeStorage.js';
import {useHealthRoster} from '../components/observability/useHealthRoster.js';
import {civicScopeIds} from '../data/observability/civicScope.js';

const SettingsContext = createContext();

function canUseRemoteSettingsSync() {
    return getRuntimeCapabilities().allowRemoteSettingsSync;
}

// Preferences and local interaction state that do not change the global
// dataset inputs. Following and reading-history writes can land directly in
// local storage between two SettingsContext snapshots.
function globalDatasetSettings(settings) {
    const dataSettings = { ...settings, weather: { ...settings.weather } };
    delete dataSettings.lastUpdated;
    // Home presentation preferences never invalidate the application-wide dataset.
    delete dataSettings.uiMode;
    delete dataSettings.language;
    delete dataSettings.homeExecution;
    delete dataSettings.timeline;
    delete dataSettings.newspaper;
    delete dataSettings.insight;
    delete dataSettings.hub;
    delete dataSettings.weather.activeCity;
    delete dataSettings.followedTopics;
    delete dataSettings.readingHistory;
    delete dataSettings.topicNotifications;
    return JSON.stringify(dataSettings);
}

function projectSavedSettings(previous, settings) {
    const datasetsChanged = globalDatasetSettings(previous.settings) !== globalDatasetSettings(settings);
    return {
        settings,
        settingsVersion: previous.settingsVersion + (datasetsChanged ? 1 : 0),
    };
}

export function SettingsProvider({ children }) {
    const [{ settings, settingsVersion }, setSettingsState] = useState(() => ({
        settings: getSettings(),
        settingsVersion: 0,
    }));
    const [settingsError, setSettingsError] = useState(null);
    useHealthRoster('civic',civicScopeIds([...tabPlaces(settings?.upAhead,'alerts'),...tabPlaces(settings?.upAhead,'civics')]));

    const updateSettings = useCallback((newSettings) => {
        if (!saveSettings(newSettings)) {
            setSettingsError(STORAGE_WRITE_FAILURE_MESSAGE);
            return false;
        }
        setSettingsError(null);
        const freshSettings = getSettings();
        setSettingsState(previous => projectSavedSettings(previous, freshSettings));
        return true;
    }, []);

    const reloadSettings = useCallback(() => {
        const freshSettings = getSettings();
        setSettingsState(previous => projectSavedSettings(previous, freshSettings));
    }, []);

    useEffect(() => {
        if (!canUseRemoteSettingsSync()) {
            return;
        }

        let active = true;
        const syncWithServer = async () => {
            try {
                const remoteSettings = await fetchSettingsFromApi();
                if (active && acceptRemoteSettings(remoteSettings)) reloadSettings();
            } catch (err) {
                console.warn('[Settings] Failed to sync with server', err);
            }
        };

        syncWithServer();
        return () => { active = false; };
    }, [reloadSettings]);

    useEffect(() => {
        const handleStorageChange = (event) => {
            if (event.key === 'dailyEventAI_settings') {
                console.log('[SettingsContext] Syncing settings from another tab');
                reloadSettings();
            }
        };

        window.addEventListener('storage', handleStorageChange);
        window.addEventListener(FOLLOWED_TOPICS_CHANGED, reloadSettings);
        return () => {
            window.removeEventListener('storage', handleStorageChange);
            window.removeEventListener(FOLLOWED_TOPICS_CHANGED, reloadSettings);
        };
    }, [reloadSettings]);

    useEffect(() => {
        if (settings.fontSize) {
            document.documentElement.style.setProperty('--text-size', settings.fontSize + 'px');
        }
    }, [settings.fontSize]);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', settings.theme || 'dark');
        // The phone's own bar above the page takes the page's colour.
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', settings.theme === 'light' ? '#FFFFFF' : '#0A0D11');
    }, [settings.theme]);

    useEffect(() => { void applyLanguage(settings.language); }, [settings.language]);

    return (
        <SettingsContext.Provider value={{ settings, updateSettings, reloadSettings, settingsVersion, settingsError }}>
            {children}
        </SettingsContext.Provider>
    );
}

export function useSettings() {
    const context = useContext(SettingsContext);
    if (!context) {
        throw new Error('useSettings must be used within SettingsProvider');
    }
    return context;
}
