import { useCallback } from 'react';
import { useSettings } from '../context/SettingsContext';
import { getRuntimeCapabilities } from '../runtime/runtimeCapabilities';
import { getSettings, saveSettings } from '../utils/storage';
import { createSettingsBackup, previewSettingsRestore } from '../utils/settingsBackup';

export function useSettingsPageViewModel() {
  const { settings, updateSettings, reloadSettings, settingsError } = useSettings();
  const runtime = getRuntimeCapabilities();

  const getBackupData = useCallback(() => createSettingsBackup(getSettings()), []);
  const previewImport = useCallback(imported => previewSettingsRestore(getSettings(), imported.settings).changes, []);
  const applyImport = useCallback((imported, reviewedChanges) => {
    const { changes, nextSettings } = previewSettingsRestore(getSettings(), imported.settings);
    if (JSON.stringify(changes) !== JSON.stringify(reviewedChanges)) return { status: 'stale', changes };
    if (!changes.length) return { status: 'unchanged' };
    if (!saveSettings(nextSettings, { syncRemote: false })) return { status: 'failed' };
    reloadSettings();
    return { status: 'saved', count: changes.length };
  }, [reloadSettings]);

  return {
    settings,
    settingsError,
    updateSettings,
    reloadSettings,
    isStaticHost: Boolean(runtime.isStaticHost),
    getBackupData,
    previewImport,
    applyImport,
  };
}
