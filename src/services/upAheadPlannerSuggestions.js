import { addCalendarDays } from '../utils/dateKey.js';
import { buildPlannerMergePayload } from '../utils/plannerIntelligenceBridge.js';
import {
  isUpAheadItemActive, mergeUpAheadItems, upAheadDateKey,
  upAheadEventDayKey, upAheadPlannerDayKey, upAheadOccurrenceKey, sameUpAheadOccurrence, sameUpAheadDisplayOccurrence,
} from './upAheadLifecycle.js';
import { isActualOfferText } from './upAheadService.js';
import { classifyRetailOffer, isLocalHoliday, matchesLocalAlert, isActionableCivicNotice, isActionableLocalAlert } from './upAheadLocalPolicy.js';
import { groupReviewOnlyEventListings } from './upAheadReviewGrouping.js';
import { isReleaseNearby, matchesUpAheadLocation } from './upAheadLocation.js';
import { categoryPlaces } from './upAheadTabPlaces.js';
import { isHolidayPlace } from './holidayCalendar.js';
import { groupMembers, groupUpAheadListings } from './upAheadGrouping.js';
import { announcesRelease } from './upAheadContentRules.js';

export function getUpAheadPlannerSuggestions(data, savedPlan, blacklist, settings, now = Date.now()) {
  const saved = Object.entries(savedPlan || {}).flatMap(([date, items]) => (items || []).map(item => ({ ...item, date: upAheadDateKey(item) || date })));
  const candidates = (data?.timeline || []).flatMap(day => day.items || []);
  // Ambiguous source-review groups must never auto-select a physical session
  // or emit multiple duplicate Planner suggestions. Events/Suggested still
  // expose every original listing for the user to choose independently.
  const reviewGroups = groupReviewOnlyEventListings(candidates)
    .filter(item => item.reviewGroupStatus === 'POSSIBLE_DUPLICATE_UNCONFIRMED');
  const needsSourceChoice = new Set(reviewGroups.flatMap(item =>
    item.reviewAlternateListings.map(source => source.id)));
  const eligibleCandidates = candidates.filter(item => !(item.category === 'events' && item.sourceGroup === 'chennai-calendar' && needsSourceChoice.has(item.id)));
  // Saved or dismissed by the user, under its own key or an unambiguous old ID.
  const isDecided = item => {
    // A bare legacy publisher ID can belong to several distinct occurrences.
    const matchedLegacy = [item.id, item.hiddenKey, item.canonicalId].filter(id => blacklist?.has(id));
    const unambiguousLegacy = matchedLegacy.length > 0 && candidates
      .filter(row => [row.id, row.hiddenKey, row.canonicalId].some(id => matchedLegacy.includes(id)))
      .every(row => sameUpAheadOccurrence(row, item));
    return blacklist?.has(upAheadOccurrenceKey(item)) || unambiguousLegacy
      || saved.some(row => sameUpAheadDisplayOccurrence(row, item));
  };
  // One choice covers every listing of the same event.
  const open = groupUpAheadListings(mergeUpAheadItems(eligibleCandidates, { preferEventCategory: true }))
    .map(groupMembers).filter(members => !members.some(isDecided)).flat();
  const eligible = open.filter(item => {
    const date = upAheadDateKey(item);
    const today = upAheadEventDayKey(now, item);
    const lastDay = addCalendarDays(today, 6);
    const planDate = upAheadPlannerDayKey(item, now);
    const release = item.category === 'movies';
    const locations = categoryPlaces(settings, item.category);
    const local = release ? isReleaseNearby(item, locations)
      : item.category === 'festivals' ? isHolidayPlace(item.city, locations) : matchesUpAheadLocation(item, locations);
    const offer = ['shopping', 'offer'].includes(item.category);
    return !(settings?.categories?.[item.category] === false || item.plannerEligible !== true || item.dateConfidence === 'tentative' || !date
      || !planDate || planDate < today || planDate > lastDay || !isUpAheadItemActive(item, now)
      || item.suppressionReason || item.displayEligible === false || !local
      || (offer && (!isActualOfferText(`${item.title || ''} ${item.description || item.summary || ''}`, settings) || !classifyRetailOffer(item, locations)))
      || (['airlines', 'airline_offer'].includes(item.category) && !isActualOfferText(`${item.title || ''} ${item.description || item.summary || ''}`, settings))
      || (item.category === 'festivals' && !isLocalHoliday(item))
      || (['alerts', 'weather_alerts', 'civic'].includes(item.category) && !matchesLocalAlert(item, locations))
      || (item.category === 'civic' && !isActionableCivicNotice(item))
      || (item.category === 'alerts' && !isActionableLocalAlert(item))
      || (release && item.sourceGroup !== 'tmdb' && !announcesRelease(item.title)));
  });
  return groupUpAheadListings(eligible).flatMap(item => {
    const date = upAheadDateKey(item);
    const planDate = upAheadPlannerDayKey(item, now);
    const payload = buildPlannerMergePayload({ ...item, eventDateKey: date });
    return payload ? [{ ...payload, planDate, upAheadIds: item.upAheadIds, occurrenceKey: upAheadOccurrenceKey(item) }] : [];
  }).sort((a, b) => a.planDate.localeCompare(b.planDate));
}
