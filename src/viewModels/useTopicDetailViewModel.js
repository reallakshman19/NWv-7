import { useFollowingTabViewModel } from './useFollowingTabViewModel.js';

export function useTopicDetailViewModel(topicId) {
  const vm = useFollowingTabViewModel();
  return {
    topic: vm.followedTopics.find(item => item.id === topicId),
    articles: vm.topicNews[topicId] || [],
    newsLoading: vm.newsLoading,
    status: vm.remoteState[topicId],
    isRead: vm.isRead,
    onRead: vm.addToHistory,
    onLookup: vm.refreshTopic,
  };
}
