import fs from 'node:fs';

const fail = (message) => {
  console.error(`FAIL: ${message}`);
  process.exit(1);
};

const pass = (condition, message) => {
  if (!condition) fail(message);
};

const exists = path => fs.existsSync(path);
const read = path => fs.readFileSync(path, 'utf8');

[
  'src/data/slo/applyDatasetSlo.js',
  'src/components/DataStateBoundary.jsx',
  'src/components/data-state/index.js',
  'src/data/datasets/index.js',
  'src/data/datasets/followingDataset.js',
  'scripts/test_hardening_release5FB_static.mjs',
].forEach(path => {
  pass(exists(path), `Missing Release 5F-B/5C prerequisite: ${path}`);
});

[
  'src/viewModels/useFollowingTabViewModel.js',
  'src/pages/FollowingPage.jsx',
  'src/viewModels/useFollowingTabViewModel.cert.test.js',
  'src/pages/FollowingPage.release5FC.cert.test.jsx',
].forEach(path => {
  pass(exists(path), `Missing Release 5F-C file: ${path}`);
});

const registry = read('src/data/datasets/index.js');
const followingDataset = read('src/data/datasets/followingDataset.js');
const vm = read('src/viewModels/useFollowingTabViewModel.js');
const page = read('src/pages/FollowingPage.jsx');
const plannerPage = read('src/pages/MyPlannerPage.jsx');

pass(plannerPage.includes('usePlannerTabViewModel'), 'Release 5F-B prerequisite missing: MyPlannerPage not migrated');
pass(plannerPage.includes('DataStateBoundary'), 'Release 5F-B prerequisite missing: MyPlannerPage missing DataStateBoundary');

pass(registry.includes('following'), 'DATASET_LOADERS must register following');
pass(followingDataset.includes('applyDatasetSlo'), 'followingDataset must be SLO-wrapped from Release 5C');
pass(
  followingDataset.includes("datasetId: 'following'") || followingDataset.includes('datasetId: "following"'),
  'followingDataset must emit datasetId following'
);

pass(!vm.includes('useDataset'), 'Following must not start a second lookup');
pass(vm.includes('useTopics()'), 'Following view model must read the canonical topic projection');
pass(vm.includes('refresh: topics.refreshTopics'), 'Following refresh must use the same topic owner');
pass(!followingDataset.includes('fetchAllTopicsNews'), 'Following diagnostic adapter must be read-only');
pass(page.includes('useFollowingTabViewModel'), 'FollowingPage must use Following ViewModel');
pass(page.includes('DataStateBoundary'), 'FollowingPage must use DataStateBoundary');
pass(page.includes('treatEmptyAsReady={true}'), 'FollowingPage must treat empty following state as valid ready UI');
pass(!page.includes("from '../context/TopicContext"), 'FollowingPage must not import TopicContext directly');
for (const token of ['TopicSearch', 'FollowingStories', 'Your Topics', 'No topics followed yet', 'Unread only', 'Starter topics']) {
  pass(page.includes(token), `FollowingPage lost UI token: ${token}`);
}

// Note: Insight and Main tab view models were added in later releases (5G, expected)

const pkg = JSON.parse(read('package.json'));

pass(
  pkg.scripts?.['test:hardening:release5FC'] === 'node scripts/test_hardening_release5FC_static.mjs',
  'package.json missing test:hardening:release5FC script'
);

pass(
  typeof pkg.scripts?.['test:following-migration'] === 'string',
  'package.json missing test:following-migration script'
);

[
  'useFollowingTabViewModel.cert.test.js',
  'FollowingPage.release5FC.cert.test.jsx',
].forEach(testFile => {
  pass(
    pkg.scripts['test:following-migration'].includes(testFile),
    `package.json test:following-migration missing ${testFile}`
  );
});

[
  'date-fns',
  'lodash',
  'zod',
].forEach(dep => {
  pass(!pkg.dependencies?.[dep], `Release 5F-C must not add dependency ${dep}`);
  pass(!pkg.devDependencies?.[dep], `Release 5F-C must not add devDependency ${dep}`);
});

const workflowDir = '.github/workflows';

if (exists(workflowDir)) {
  const workflowFiles = fs.readdirSync(workflowDir)
    .filter(file => file.endsWith('.yml') || file.endsWith('.yaml'));

  for (const file of workflowFiles) {
    const content = read(`${workflowDir}/${file}`);
    pass(!content.includes('release5FC'), `Release 5F-C must not modify workflows: ${file}`);
  }
}

console.log('PASS: Release 5F-C corrected Following migration gates');
