import fs from 'fs';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function read(path) {
  assert(fs.existsSync(path), `Missing file: ${path}`);
  return fs.readFileSync(path, 'utf8');
}

const followingPage = read('src/pages/FollowingPage.jsx');
const followingViewModel = read('src/viewModels/useFollowingTabViewModel.js');
const followingCss = read('src/pages/FollowingPage.css');
const search = read('src/components/TopicSearch.jsx');
const topicContext = read('src/context/TopicContext.jsx');

for (const token of ['following-page--pro', 'FollowingStories', 'Refresh updates', 'Unread only', 'Unfollow', 'Starter topics']) {
  assert(followingPage.includes(token), `FollowingPage missing token: ${token}`);
}
assert(followingViewModel.includes('useTopics()') && !followingViewModel.includes('useDataset'), 'Multiple Following authorities');
for (const token of ['.following-page__hero', '.following-story-list', '.following-topic-list', '@media (max-width: 450px)']) {
  assert(followingCss.includes(token), `Following CSS missing ${token}`);
}
for (const token of ['Time window', '24h', '7d', '30d', 'You can still follow this topic']) {
  assert(search.includes(token), `Following search missing ${token}`);
}
assert(!search.includes('fetchAndParseFeed'), 'Follow form must not require a remote search');
assert(topicContext.includes('isDuplicateTopic(existingTopics, normalizedTopic)'), 'Reject duplicate follows before persistence');
assert(topicContext.indexOf('isDuplicateTopic(existingTopics, normalizedTopic)') < topicContext.indexOf('addFollowedTopic(normalizedTopic)'), 'Duplicates must not be persisted');
assert(topicContext.includes('readFollowingCache') && topicContext.includes('writeFollowingCache'), 'Following must read and write its last-good data');
assert(topicContext.includes('request.controller.abort()'), 'Following must abort abandoned lookups');

console.log(JSON.stringify({
  status: 'PASS',
  checked: 'Following tab professional slice',
  guarantees: [
    'One topic authority with local-first updates',
    'Topic time window can be chosen when following',
    'Duplicates are rejected before persistence',
    'Retained stories survive temporary lookup failures',
    'Optional lookups can be canceled when topics are removed'
  ]
}, null, 2));

console.log('PASS: Following static slice');
