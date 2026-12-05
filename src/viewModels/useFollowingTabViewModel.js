import { useEffect } from 'react';
import { useTopics } from '../context/TopicContext.jsx';

export function useFollowingTabViewModel() {
  const topics = useTopics();
  const { loadExistingBuzz, followedTopics } = topics;
  const hasTopics = followedTopics.length > 0;
  useEffect(() => {
    if (hasTopics) void loadExistingBuzz?.();
  }, [hasTopics, loadExistingBuzz]);
  return {
    ...topics,
    envelope: {
      ok: true,
      datasetId: 'following',
      source: 'local',
      freshness: topics.updates.length ? 'fresh' : 'empty',
      data: { followedTopics: topics.followedTopics, topicNews: topics.topicNews },
    },
    handleSuggestionClick: topics.addTopic,
    refresh: topics.refreshTopics,
  };
}
