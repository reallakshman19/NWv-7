import { beginOperation } from '../../data/diagnosticsStore.js';
import {detailLimit,publishAuditRows,topStoryAuditRow} from '../../data/observability/rankingAudit.js';
import {getTopStoryDedupeKey} from './topStoriesCandidates.js';
import { getTopStoriesPolicy } from './topStoriesPolicy.js';
import {
  classifyTopStoryEvent,
  getPublicInterestScore,
  TOP_STORY_EVENT_TYPES,
} from './topStoriesEventClassifier.js';
import {
  extractTopStorySignals,
  isTopStoryTimeEligible,
} from './topStoriesSignals.js';
import { getSlotDecision } from './topStoriesEvidenceAdmission.js';
import { buildClusteredTopFeedSignalMap, expandTopFeedEvidenceRows } from './topStoriesTopFeedSignals.js';
import {
  buildTopStoryScoreBreakdown,
  getThresholdMargin,
} from './topStoriesScoreBreakdown.js';
import {
  buildTopStoryCandidates as buildCandidates,
  buildTopStoryCandidatesWithTrace,
} from './topStoriesCandidates.js';
import { explainTopStoryRank } from './topStoriesExplanation.js';
import { selectTopStorySlotsWithTrace } from './topStoriesSelection.js';
import {
  cloneTopStoriesPolicy,
  compareRankedTopStories,
  resolveTopStoriesDisplayDepth,
} from './topStoriesEvaluationSupport.js';

export const TOP_STORIES_RANKER_VERSION =
  'nw-top-stories-ranker-observed-v1';

const COLD_START_CRITICAL_EVENTS = new Set([
  TOP_STORY_EVENT_TYPES.PUBLIC_SAFETY,
  TOP_STORY_EVENT_TYPES.DISASTER,
  TOP_STORY_EVENT_TYPES.WAR_CONFLICT,
  TOP_STORY_EVENT_TYPES.CIVIC_ALERT,
]);

function getPenalty(signals, eventType, policy) {
  let penalty = 0;
  if (signals.timestampConfidence === 'low') penalty += 22;
  if (signals.ageHours > policy.fallbackWindowHours) penalty += 35;
  if (eventType === TOP_STORY_EVENT_TYPES.ENTERTAINMENT_PROMO) {
    penalty += 18;
  }
  if (signals.isLiveLike && !signals.hasFreshLiveEvidence) penalty += 20;
  return penalty;
}

function getBreakingLiveScore(signals, policy) {
  if (signals.timestampConfidence === 'low') return 0;
  if (
    signals.isBreaking &&
    signals.ageHours <= policy.primaryWindowHours
  ) {
    return 1;
  }
  if (
    signals.isLiveLike &&
    signals.hasFreshLiveEvidence &&
    signals.ageHours <= policy.liveMaxHours
  ) {
    return 0.72;
  }
  return 0;
}

function isColdStartCritical(signals, event, publicInterestScore) {
  return signals.ageMinutes <= 15 &&
    signals.timestampConfidence === 'high' &&
    signals.sourceQualityScore >= 0.75 &&
    publicInterestScore >= 0.9 &&
    event.qualified !== false &&
    COLD_START_CRITICAL_EVENTS.has(event.eventType) &&
    event.eventType !== TOP_STORY_EVENT_TYPES.ENTERTAINMENT_PROMO;
}

function getPriorityBucket({ coldStartCritical }) {
  return coldStartCritical ? 2 : 1;
}

function getPriorityBucketLabel(priorityBucket) {
  return priorityBucket === 2 ? 'cold-start-critical' : 'standard';
}

export function buildTopStoryCandidates(input = {}) {
  return buildCandidates(input);
}

export function scoreTopStoryCandidate(story, context = {}) {
  const policy = context.policy || getTopStoriesPolicy();
  const event = classifyTopStoryEvent(story);
  const signals = extractTopStorySignals(story, { ...context, policy });
  const publicInterestScore = getPublicInterestScore(event.eventType);
  const breakingLiveScore = getBreakingLiveScore(signals, policy);
  const penalties = getPenalty(signals, event.eventType, policy);
  const scoreBreakdown = buildTopStoryScoreBreakdown({
    ...signals,
    publicInterestScore,
    breakingLiveScore,
    penalties,
    policy,
  });
  const rawScore = scoreBreakdown.rawScore;
  const normalizedScore = scoreBreakdown.normalizedScore;
  const slotDecision = getSlotDecision(
    signals,
    event,
    policy,
    normalizedScore,
  );
  const coldStartCritical = isColdStartCritical(
    signals,
    event,
    publicInterestScore,
  );
  const priorityBucket = getPriorityBucket({ coldStartCritical });

  return {
    ...story,
    sourceCount: signals.sourceCount,
    allSources: signals.allSources,
    _topStoryRank: {
      score: rawScore,
      normalizedScore,
      maxWeightedScore: scoreBreakdown.maxWeightedScore,
      scoreBreakdown,
      weightedContributions: scoreBreakdown.contributions,
      priorityBucket,
      priorityBucketLabel: getPriorityBucketLabel(priorityBucket),
      coldStartCritical,
      ageBand: slotDecision.ageBand,
      admissionThreshold: slotDecision.admissionThreshold,
      thresholdMargin: getThresholdMargin(
        normalizedScore,
        slotDecision.admissionThreshold,
      ),
      slotBand: slotDecision.slotBand,
      admissionReason: slotDecision.admissionReason,
      eventType: event.eventType,
      eventQualified: event.qualified !== false,
      eventEvidence: event.evidence || [],
      freshnessScore: signals.freshnessScore,
      publicInterestScore,
      consensusScore: signals.consensusScore,
      breakingLiveScore,
      penalties,
      timestampConfidence: signals.timestampConfidence,
      ageHours: signals.ageHours,
      ageMinutes: signals.ageMinutes,
      sourceQualityScore: signals.sourceQualityScore,
      locationRelevanceScore: signals.locationRelevanceScore,
      locationRelevanceTarget: signals.locationRelevanceTarget,
      locationRelevanceConfidence: signals.locationRelevanceConfidence,
      locationRelevanceEvidence: signals.locationRelevanceEvidence,
      sourceCount: signals.sourceCount,
      corroboratingSourceCount: signals.corroboratingSourceCount,
      independentEvidenceCount: signals.independentEvidenceCount,
      hasIndependentEvidence: signals.hasIndependentEvidence,
      isAggregatorSource: signals.isAggregatorSource,
      topFeedPresent: signals.topFeedPresent,
      topFeedHits: signals.topFeedHits || 0,
      topFeedCorroborationHits: signals.topFeedCorroborationHits || 0,
      clusterKey: signals.clusterKey,
    },
  };
}

function withAuthoritativeRank(story, index) {
  return {
    ...story,
    _topStoryRank: {
      ...story._topStoryRank,
      authoritativeRank: index + 1,
    },
  };
}

export function evaluateTopStories(input = {}, options = {}) {
  const finish = beginOperation({moduleId:'main',operation:'top-stories-ranking',stage:'ranking',policyVersion:TOP_STORIES_RANKER_VERSION});
  try {
  const policy = getTopStoriesPolicy(options.policy || {});
  const nowMs = input.nowMs ?? options.nowMs ?? Date.now();
  const topFeedItems = expandTopFeedEvidenceRows(input.topFeedItems || []);
  const candidateResult = buildTopStoryCandidatesWithTrace({
    ...input,
    topFeedItems,
    policy,
    nowMs,
  });
  const usableTopFeedRows = [
    ...topFeedItems,
    ...expandTopFeedEvidenceRows(input.topFeedEvidence || []),
  ].filter(row => row && isTopStoryTimeEligible(row, nowMs, policy));
  const context = {
    policy,
    nowMs,
    settings: input.settings || {},
    topFeedSignalMap: buildClusteredTopFeedSignalMap(candidateResult.candidates, usableTopFeedRows),
  };
  const scoredCandidates = candidateResult.candidates
    .map(story => scoreTopStoryCandidate(story, context))
    .sort(compareRankedTopStories)
    .map(withAuthoritativeRank);
  const displayDepth = resolveTopStoriesDisplayDepth(input, options);
  const selection = selectTopStorySlotsWithTrace(
    scoredCandidates,
    {
      ...options,
      policy,
      displayDepth,
    },
  );
  const selected = selection.selected;
  const displayed = selection.displayed;

  const invalidScores=scoredCandidates.some(row=>!Number.isFinite(row._topStoryRank?.score));
  finish({outcome:invalidScores?'partial':'success',usable:true,reasonCodes:invalidScores?['PROC-03']:[],metrics:{inputCount:candidateResult.rawInputCount,normalizedCount:scoredCandidates.length,duplicateCount:Math.max(0,candidateResult.rawInputCount-scoredCandidates.length),outputCount:displayed.length}});
  if(detailLimit('main'))try{
    const ordinals=new Map(scoredCandidates.map((row,i)=>[getTopStoryDedupeKey(row),i+1]));
    publishAuditRows(finish,'main','top-candidate',scoredCandidates.length,i=>topStoryAuditRow(scoredCandidates[i],selection.selectionTrace[i],i),{policyVersion:TOP_STORIES_RANKER_VERSION});
    publishAuditRows(finish,'main','top-build',candidateResult.candidateBuildTrace.length,i=>{const row=candidateResult.candidateBuildTrace[i];return {ordinal:i+1,disposition:row.buildDisposition,reasons:[row.reasonCode],values:{sourceRowIndex:row.sourceRowIndex,representativeOrdinal:ordinals.get(row.representativeKey)}};},{policyVersion:TOP_STORIES_RANKER_VERSION});
  }catch{/* optional detail */}
  return {
    nowMs,
    policySnapshot: cloneTopStoriesPolicy(policy),
    rawInputCount: candidateResult.rawInputCount,
    candidates: candidateResult.candidates,
    scoredCandidates,
    admittedCandidates: scoredCandidates.filter(item => (
      ['primary', 'secondary', 'fallback']
        .includes(item._topStoryRank?.slotBand)
    )),
    selected,
    displayed,
    candidateBuildTrace: candidateResult.candidateBuildTrace,
    selectionTrace: selection.selectionTrace,
    rankedCount: selected.length,
    displayDepth,
    displayedCount: displayed.length,
    rankedIds: selected.map(item => item.id || null),
    displayedTopNIds: displayed.map(item => item.id || null),
  };
  } catch(error) { finish({outcome:'failed',reasonCodes:['PROC-02']}); throw error; }
}

export function rankTopStories(input = {}, options = {}) {
  return evaluateTopStories(input, options).selected;
}

export function selectTopStorySlots(ranked = [], options = {}) {
  const policy = options.policy || getTopStoriesPolicy();
  return selectTopStorySlotsWithTrace(
    ranked,
    { ...options, policy },
  ).selected;
}

export { explainTopStoryRank };
