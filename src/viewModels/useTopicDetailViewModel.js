import { useFollowingTabViewModel } from './useFollowingTabViewModel.js';

export function useTopicDetailViewModel(topicId) {
  const vm = useFollowingTabViewModel();
  return {
    ...vm,
    topic: vm.followedTopics.find(item => item.id === topicId),
    desk: vm.desks[topicId],
    status: vm.remoteState[topicId],
    onRead: vm.addToHistory,
    onLookup: vm.refreshTopic,
  };
}
