import { describe, expect, it } from 'vitest';
import {
  createSettingsBackup,
  parseSettingsBackup,
  previewSettingsRestore,
  SETTINGS_BACKUP_MAX_BYTES
} from './settingsBackup.js';
import { getDefaultSettings } from './storage.js';

describe('portable Settings backup', () => {
  it('round-trips supported defaults and deliberately carries false and empty preferences', () => {
    const settings = { ...getDefaultSettings(), enableCache: false, sectionKeywords: { world: [] } };
    const backup = createSettingsBackup(settings);
    const imported = parseSettingsBackup(JSON.stringify(backup));
    expect(imported).toEqual({ settings: backup.settings, ignored: 0, invalid: 0 });
    expect(imported.settings).toMatchObject({ enableCache: false, sectionKeywords: { world: [] } });
    expect(previewSettingsRestore(settings, imported.settings).changes).toEqual([]);
  });

  it('excludes credentials, secret-bearing URLs, and personal data at every boundary', () => {
    const data = {
      geminiKey: 'gemini-secret', alphaVantageKey: 'market-secret',
      customFeeds: ['https://example.invalid/?token=feed-secret'], sources: { customRssUrls: ['private-url'] },
      followedTopics: [{ name: 'private-topic' }], readingHistory: ['private-history'],
      fontSize: 22, weather: { tempUnit: 'fahrenheit', token: 'weather-secret' },
      market: { showIndices: false, account: { token: 'other-secret' } },
    };
    expect(createSettingsBackup(data).settings).toEqual({
      fontSize: 22, weather: { tempUnit: 'fahrenheit' }, market: { showIndices: false }
    });
    const imported = parseSettingsBackup(JSON.stringify({ settings: data, watchlist: ['private-watch'], hiddenEvents: [] }));
    expect(imported.settings).toEqual(createSettingsBackup(data).settings);
    const current = { theme: 'dark', fontSize: 19, geminiKey: 'current-secret', followedTopics: ['keep-me'] };
    const result = previewSettingsRestore(current, imported.settings);
    expect(result.nextSettings).toMatchObject({ theme: 'dark', fontSize: 22, geminiKey: 'current-secret', followedTopics: ['keep-me'] });
    expect(JSON.stringify(result.changes)).not.toMatch(/secret|private|keep-me/);
    expect(imported.ignored).toBeGreaterThanOrEqual(8);
  });

  it('carries the main cities and the cities of a single tab', () => {
    const upAhead = { locations: ['Mumbai', 'Pune'], tabs: { events: ['Kochi'] } };
    expect(createSettingsBackup({ upAhead: { ...upAhead, tabs: { ...upAhead.tabs, other: ['x'] } } }).settings).toEqual({ upAhead });
  });

  it('reads raw older settings files without resetting omitted siblings', () => {
    const imported = parseSettingsBackup('{"theme":"light","weather":{"showHumidity":false}}');
    const current = { theme: 'dark', weather: { showHumidity: true, activeCity: 'muscat' }, dev: { min: 1 } };
    expect(previewSettingsRestore(current, imported.settings)).toEqual({
      changes: [
        { path: 'theme', before: 'dark', after: 'light' },
        { path: 'weather.showHumidity', before: true, after: false },
      ],
      nextSettings: { ...current, theme: 'light', weather: { showHumidity: false, activeCity: 'muscat' } }
    });
    expect(current.weather.showHumidity).toBe(true);
  });

  it('does not accept malformed settings or non-portable destinations', () => {
    const imported = parseSettingsBackup('{"settings":{"fontSize":999,"theme":"light","customFeeds":["https://example.invalid"],"weather":{"tempUnit":5},"upAhead":{"keywords":{"markets":[1],"alerts":[{}]}}}}');
    expect(imported).toEqual({ settings: { theme: 'light' }, ignored: 5, invalid: 3 });
  });

  it.each(['{', '[]', '{"settings":null}', '{"format":"newsnweather-settings","version":2,"settings":{"theme":"light"}}',
    '{"settings":{"unknown":"data"}}', '{"format":"other","version":1,"settings":{"theme":"light"}}'])(
    'rejects unusable backup %s', text => expect(() => parseSettingsBackup(text)).toThrow()
  );

  it('checks the encoded file size, and skips deeply nested ignored data', () => {
    expect(() => parseSettingsBackup('é'.repeat(SETTINGS_BACKUP_MAX_BYTES >> 1) + 'z')).toThrow('256 KB');
    const nested = '{"child":'.repeat(11000) + 'true' + '}'.repeat(11000);
    expect(parseSettingsBackup('{"theme":"light","unused":' + nested + '}').settings).toEqual({ theme: 'light' });
  });
});
