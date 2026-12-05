import { useTopics } from '../context/TopicContext.jsx';

export function useFollowingTabViewModel() {
  const topics = useTopics();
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
