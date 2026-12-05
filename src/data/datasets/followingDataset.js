import { makeEnvelope, ENVELOPE_SOURCES, ENVELOPE_FRESHNESS } from '../dataEnvelope.js';
import { applyDatasetSlo } from '../slo/applyDatasetSlo.js';
import { getSettings } from '../../utils/storage.js';
import { readFollowingCache, projectFollowing } from '../../services/followingDesk.js';
import { FOLLOWING_ALERTS_KEY } from '../../services/followingWatch.js';

// Health/diagnostic compatibility only. The app's TopicProvider owns Following
// and is the only place allowed to start a user-requested lookup.
export async function load() {
  let settings = {};
  let storage;
  try { settings = getSettings() || {}; storage = globalThis.localStorage; } catch { /* optional storage */ }
  const followedTopics = Array.isArray(settings.followedTopics)
    ? settings.followedTopics.filter(topic => topic?.id && (topic.name || topic.query)) : [];
  const retained = readFollowingCache(storage, followedTopics);
  const { topicNews, updates } = projectFollowing(followedTopics, {}, retained);
  let alertsEnabled = false;
  try { alertsEnabled = storage?.getItem(FOLLOWING_ALERTS_KEY) === '1'; } catch { /* optional storage */ }
  return applyDatasetSlo(makeEnvelope({
    datasetId: 'following',
    ok: true,
    source: ENVELOPE_SOURCES.CACHE,
    freshness: updates.length ? ENVELOPE_FRESHNESS.STALE : ENVELOPE_FRESHNESS.EMPTY,
    data: {
      followedTopics, topicNews, failedTopics: [],
      notificationState: { enabled: alertsEnabled, delivery: 'open-app-browser-alerts' }
    },
    diagnostics: [{
      event: followedTopics.length ? 'followingDataset.cached_diagnostics' : 'followingDataset.empty',
      severity: 'info',
      message: 'Read-only Following snapshot. No topic acquisition attempted.',
    }],
  }));
}
