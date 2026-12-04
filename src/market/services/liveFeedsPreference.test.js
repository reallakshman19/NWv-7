// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_FEEDS_PREF_KEY, liveFeedsStore } from './liveFeedsPreference.js';

describe('liveFeedsPreference', () => {
  beforeEach(() => {
    localStorage.removeItem(LIVE_FEEDS_PREF_KEY);
    liveFeedsStore.resetForTest();
  });

  it('keeps Off in memory when browser storage refuses writes', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceeded'); });
    try {
      liveFeedsStore.setEnabled(false);
      expect(liveFeedsStore.getSnapshot()).toBe(false);
    } finally {
      write.mockRestore();
      warn.mockRestore();
    }
  });

  it('keeps optional feeds off on first load and persists an explicit choice', () => {
    expect(liveFeedsStore.getSnapshot()).toBe(false);
    expect(localStorage.getItem(LIVE_FEEDS_PREF_KEY)).toBeNull();

    liveFeedsStore.setEnabled(false);
    expect(liveFeedsStore.getSnapshot()).toBe(false);
    expect(JSON.parse(localStorage.getItem(LIVE_FEEDS_PREF_KEY))).toBe(false);

    liveFeedsStore.toggle();
    expect(liveFeedsStore.getSnapshot()).toBe(true);
    expect(JSON.parse(localStorage.getItem(LIVE_FEEDS_PREF_KEY))).toBe(true);
  });
});
