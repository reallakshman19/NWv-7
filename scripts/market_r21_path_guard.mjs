/**
 * The Market workpack isolation allowlist applies when an actual Market
 * runtime/policy file changes. Running it for every unrelated PR made
 * Newspaper-only changes fail; testing only src/market made market policy
 * files elsewhere invisible.
 *
 * Keep these predicates independent of the allowed-path lists in each
 * workpack so an unrelated consumer cannot silently relax the trigger.
 */
export function isMarketSensitivePath(path) {
  if (typeof path !== 'string') return false;
  return path.startsWith('src/market/') ||
    path.startsWith('src/pages/MarketPage.') ||
    path.startsWith('src/services/market');
}

export function marketIsolationInput(changedFiles) {
  if (!Array.isArray(changedFiles)) throw new TypeError('Expected changed file paths');
  return changedFiles.some(isMarketSensitivePath) ? changedFiles.filter(path=>!isReviewedCrossAppObservabilityPath(path)) : [];
}

/** Narrow vNext assurance scope: one workflow, two Market policy docs, and Markdown reports. */
export function isMarketVNextAssurancePath(path) {
  return typeof path === 'string' && (
    path === '.github/workflows/market_vnext_responsive.yml' ||
    path === 'docs/market/LIVE_DASHBOARD_CHECKPOINT.md' ||
    path === 'docs/market/SOURCE_AUTHORIZATION_MATRIX.md' ||
    /^reports\/market-vnext\/[A-Za-z0-9_-]+\.md$/.test(path)
  );
}

// This cross-application workpack is intentionally not a Market-only change.
// Exact shared surfaces reviewed for OBS-R01; no Market runtime/policy file
// is exempted. Future unrelated shared files still fail the existing guards.
const OBS_SHARED=new Set([".github/workflows/observability-performance.yml","docs/OBSERVABILITY-R01.md","src/adapters/insightFetcher.js","src/adapters/insightObservedPipeline.js","src/components/BottomNav.jsx","src/components/DataHealthPanel.jsx","src/components/ErrorBoundary.jsx","src/components/SectionsDataSourceToggle.cert.test.jsx","src/components/SectionsDataSourceToggle.jsx","src/context/NewsContext.jsx","src/context/SettingsContext.jsx","src/context/WeatherContext.jsx","src/context/TopicContext.jsx","src/data/dataEnvelope.js","src/data/diagnosticsStore.js","src/data/fetchClient.js","src/data/orchestrator/appSectionsRequest.js","src/data/orchestrator/useDataset.js","src/data/pageProvenance.js","src/data/safeStorage.js","src/data/upAheadDirectPageEvidence.js","src/features/civic/civicFreshness.js","src/features/civic/civicObservability.cert.test.js","src/features/civic/civicObservability.js","src/features/civic/civicService.js","src/insight/src/pipeline/pipeline.ts","src/pages/DataHealthPage.jsx","src/pages/MainPage.jsx","src/pages/NewspaperPage.jsx","src/pages/UpAheadPage.jsx","src/pages/FollowingPage.jsx","src/pages/TopicDetail.jsx","src/pages/WeatherPage.jsx","src/features/civic/useCivicNotices.js","src/services/followingPublishedFeeds.js","src/services/followingWatch.js","src/services/newspaperEditionService.js","src/services/proxyManager.js","src/services/rssAggregator.js","src/services/sectionsFailoverLiveness.cert.test.js","src/services/topStories/topStoriesRanker.js","src/services/weatherService.js","src/utils/plannerStorage.js","src/utils/storage.js","src/viewModels/useInsightTabViewModel.js","src/viewModels/useMainTabViewModel.js","src/viewModels/useNewspaperPageViewModel.js","src/viewModels/useRefreshPageViewModel.js","src/viewModels/useUpAheadPageViewModel.js","vite.config.js"]);
export function isReviewedCrossAppObservabilityPath(path){
 return typeof path==='string'&&!isMarketSensitivePath(path)&&(OBS_SHARED.has(path)||/^src\/(?:data|components)\/observability\/[A-Za-z0-9_.-]+\.(?:js|jsx|css)$/.test(path));
}
