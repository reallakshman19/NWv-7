// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { LIVE_FEEDS_PREF_KEY, liveFeedsStore } from './liveFeedsPreference.js';

describe('liveFeedsPreference', () => {
  beforeEach(() => {
    localStorage.removeItem(LIVE_FEEDS_PREF_KEY);
    liveFeedsStore.resetForTest();
  });

  it('defaults to true (Option B) on clean boot and persists Off/On state under nw7.market.live-embeds.v1', () => {
    expect(liveFeedsStore.getSnapshot()).toBe(true);
    expect(localStorage.getItem(LIVE_FEEDS_PREF_KEY)).toBeNull();

    liveFeedsStore.setEnabled(false);
    expect(liveFeedsStore.getSnapshot()).toBe(false);
    expect(JSON.parse(localStorage.getItem(LIVE_FEEDS_PREF_KEY))).toBe(false);

    liveFeedsStore.toggle();
    expect(liveFeedsStore.getSnapshot()).toBe(true);
    expect(JSON.parse(localStorage.getItem(LIVE_FEEDS_PREF_KEY))).toBe(true);
  });
});
