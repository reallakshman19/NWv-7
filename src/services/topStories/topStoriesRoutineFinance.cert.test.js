import { describe, expect, it } from 'vitest';
import { evaluateTopStoriesCore, scoreTopStoryCandidate } from './topStoriesCore.js';
import { getSlotDecision } from './topStoriesEvidenceAdmission.js';
import { classifyTopStoryEvent, TOP_STORY_EVENT_TYPES } from './topStoriesEventClassifier.js';
import { getTopStoriesPolicy, HOURS_MS } from './topStoriesPolicy.js';

const SNAPSHOT_AT = 1797831353220;
const KOYAMBEDU = {
  id: '8899470f94617594',
  title: 'Shallot prices decrease by Rs 30, while lemon increase by Rs 20; check vegetable rates at Koyambedu Market on December 21, 2026',
  source: 'DT Next',
  sourceGroup: 'dtnext',
  publishedAt: 1797829907000,
  timestampConfidence: 'high',
};

describe('Top Stories routine finance exclusions', () => {
  it('rejects the Koyambedu bulletin when the same publisher is filed under TN and Trichy', () => {
    const result = evaluateTopStoriesCore({
      nowMs: SNAPSHOT_AT,
      sectionItems: { chennai: [KOYAMBEDU], trichy: [KOYAMBEDU] },
    });
    expect(result.scoredCandidates).toHaveLength(1);
    expect(result.scoredCandidates[0]._topStoryRank).toMatchObject({
      eventType: TOP_STORY_EVENT_TYPES.ROUTINE_BUSINESS,
      eventQualified: false,
      sourceCount: 1,
      slotBand: 'rejected',
      admissionReason: 'routine_rate_card',
    });
    expect(result.selected).toEqual([]);
  });

  it.each([
    ['Chennai gold price falls by Rs 320 per sovereign; check today’s gold, silver rate', 'routine_rate_card'],
    ['Check out petrol and diesel prices in Chennai on December 21, 2026', 'routine_rate_card'],
    ['Gold price today: Chennai rates per sovereign', 'routine_rate_card'],
    ['Stocks to buy for long term: BSE and BPCL among top 5 picks; check target prices', 'brokerage_stock_tip'],
    ['3 stocks to buy under ₹50: brokerage picks and stop loss', 'brokerage_stock_tip'],
    ['MCX gold rate at ₹1.26 lakh per 10 grams: How to trade precious metals this week?', 'brokerage_stock_tip'],
    ['Stocks to buy this week: 5 picks as markets await inflation data', 'brokerage_stock_tip'],
    ['Gold price today: Chennai rates per sovereign as traders watch the Iran war', 'routine_rate_card'],
    ['Stocks to buy as markets watch the Iran war and new tariff talks', 'brokerage_stock_tip'],
  ])('excludes an explicit routine headline: %s', (title, reason) => {
    const scored = scoreTopStoryCandidate({ ...KOYAMBEDU, title }, { nowMs: SNAPSHOT_AT });
    expect(scored._topStoryRank).toMatchObject({
      eventType: TOP_STORY_EVENT_TYPES.ROUTINE_BUSINESS,
      eventQualified: false,
      slotBand: 'rejected',
      admissionReason: reason,
    });
  });

  it('rejects a fresh price bulletin even when independent reports raise it past the primary threshold', () => {
    const story = {
      title: 'Gold price today: Chennai rates per sovereign',
      section: 'chennai',
      source: 'The Hindu',
      url: 'https://www.thehindu.com/price-card-test',
      publishedAt: SNAPSHOT_AT - 0.1 * HOURS_MS,
      timestampConfidence: 'high',
    };
    const corroborating = { ...story, source: 'Reuters', url: 'https://www.reuters.com/price-card-test' };
    const { _topStoryRank: rank } = scoreTopStoryCandidate({
      ...story, newsEvidenceRows: [story, corroborating],
    }, { nowMs: SNAPSHOT_AT });
    expect(rank.independentEvidenceCount).toBe(1);
    expect(rank.normalizedScore).toBeGreaterThan(rank.admissionThreshold);
    expect(rank).toMatchObject({ slotBand: 'rejected', admissionReason: 'routine_rate_card' });
  });

  it.each([[1, 'primary'], [5, 'secondary'], [9, 'fallback']])(
    'applies utility exclusion throughout the %s-hour window', (ageHours, ageBand) => {
      const event = classifyTopStoryEvent({ title: 'Gold price today: Chennai rates per sovereign' });
      const decision = getSlotDecision({ ageHours, timestampConfidence: 'high', sourceCount: 3 },
        event, getTopStoriesPolicy(), 1);
      expect(decision).toMatchObject({ ageBand, slotBand: 'rejected', admissionReason: 'routine_rate_card' });
    },
  );

  it.each([
    [{
      title: 'Cyclone warning issued as officials evacuate Chennai residents',
      summary: 'The storm disrupted supply and vegetable prices rose at local markets.',
    }, TOP_STORY_EVENT_TYPES.DISASTER],
    [{ title: 'Chennai municipal water outage alert for residents; check vegetable rates' },
      TOP_STORY_EVENT_TYPES.CIVIC_ALERT],
    [{ title: 'Oil prices rise on supply worries stoked by Middle East attacks' },
      TOP_STORY_EVENT_TYPES.ECONOMY_SYSTEMIC],
    [{ title: 'Gold rises as markets await US inflation data for Fed rate clues' },
      TOP_STORY_EVENT_TYPES.ECONOMY_SYSTEMIC],
    [{ title: 'Gold &amp; silver gain as dollar retreats; US inflation data, Fed rate outlook in focus: Gold Silver Rates Live Updates' },
      TOP_STORY_EVENT_TYPES.ECONOMY_SYSTEMIC],
    [{ title: 'RBI cuts repo rate; check gold prices' }, TOP_STORY_EVENT_TYPES.ECONOMY_SYSTEMIC],
    [{ title: 'Gold price today surges as markets react to the Fed rate decision' },
      TOP_STORY_EVENT_TYPES.ECONOMY_SYSTEMIC],
    [{ title: 'How the RBI rate decision changes how to trade stocks as markets await inflation data' },
      TOP_STORY_EVENT_TYPES.ECONOMY_SYSTEMIC],
    [{ title: 'Company shares rise after earnings beat expectations' }, TOP_STORY_EVENT_TYPES.ROUTINE_BUSINESS],
  ])('preserves a qualified %s story', (story, eventType) => {
    const event = classifyTopStoryEvent(story);
    expect(event).toMatchObject({ eventType, qualified: true });
    expect(event.exclusionReason).toBeUndefined();
  });
});
