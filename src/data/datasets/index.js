// Each loader's code is downloaded when it is first used. Every page header
// reaches this list, so importing the loaders here would put the Insight
// engine, the Planner and the market code into every first visit.
const onDemand = importLoader => Object.freeze({
  load: async (...args) => (await importLoader()).load(...args),
});

const marketDataset = onDemand(() => import('./marketDataset.js'));
const qualityDashboardDataset = onDemand(() => import('./qualityDashboardDataset.js'));
const sourceHealthDataset = onDemand(() => import('./sourceHealthDataset.js'));
const weatherDataset = onDemand(() => import('./weatherDataset.js'));

const sectionsDataset = onDemand(() => import('./sectionsDataset.js'));
const buzzDataset = onDemand(() => import('./buzzDataset.js'));
const upAheadDataset = onDemand(() => import('./upAheadDataset.js'));
const newspaperDataset = onDemand(() => import('./newspaperDataset.js'));
const plannerDataset = onDemand(() => import('./plannerDataset.js'));
const followingDataset = onDemand(() => import('./followingDataset.js'));
const insightDataset = onDemand(() => import('./insightDataset.js'));
const mainDataset = onDemand(() => import('./mainDataset.js'));
const dailyDigestDataset = onDemand(() => import('./dailyDigestDataset.js'));

export const DATASET_LOADERS = Object.freeze({
  market: marketDataset,
  weather: weatherDataset,
  qualityDashboard: qualityDashboardDataset,
  sourceHealth: sourceHealthDataset,

  sections: sectionsDataset,
  buzz: buzzDataset,
  upAhead: upAheadDataset,
  newspaper: newspaperDataset,
  planner: plannerDataset,
  following: followingDataset,
  insight: insightDataset,
  main: mainDataset,
  dailyDigest: dailyDigestDataset,
});

export function getDatasetLoader(datasetId) {
  return DATASET_LOADERS[datasetId] || null;
}

export function __getDatasetLoadersForTest() {
  return DATASET_LOADERS;
}
