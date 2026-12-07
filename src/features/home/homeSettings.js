export const HOME_SECTIONS=Object.freeze(['world','india','chennai','trichy','local','business','technology','entertainment','sports','social']);
export const HOME_MODES = Object.freeze(['classic', 'timeline', 'newspaper']);
export const DEFAULT_TIMELINE_SETTINGS = Object.freeze({ hours: 24, limit: 100, grouping: 'day', groupEvents: true, eventHours: 36, historyDepth: 5, similarity: 0.86, showImages:true, showSummaries:true });
export const normalizeHomeMode = value => HOME_MODES.includes(value) ? value : 'classic';
export const normalizeHomeExecution = value => ['adaptive','parallel','on-demand'].includes(value) ? value : 'adaptive';
function integer(value, min, max, fallback) {
  return Number.isInteger(value) ? Math.max(min, Math.min(max, value)) : fallback;
}
function decimal(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}
export function normalizeAcquisition(value){
  return {sections:Array.isArray(value?.sections)?HOME_SECTIONS.filter(section=>value.sections.includes(section)):[...HOME_SECTIONS],
    refreshMinutes:integer(value?.refreshMinutes,1,180,15),
    excludedPublishers:Array.isArray(value?.excludedPublishers)?[...new Set(value.excludedPublishers.filter(x=>typeof x==='string'&&/^[a-z0-9_]{1,100}$/.test(x)))].sort().slice(0,256):[],
    providerMode:['auto','published','live'].includes(value?.providerMode)?value.providerMode:'auto'};
}
export function normalizeTimelineSettings(value) {
  return { ...normalizeAcquisition(value), hours: integer(value?.hours, 1, 168, 24), limit: integer(value?.limit, 1, 500, 100),
    grouping: ['day','hour','none'].includes(value?.grouping) ? value.grouping : 'day',
    groupEvents: value?.groupEvents !== false,
    showImages:value?.showImages!==false,showSummaries:value?.showSummaries!==false,
    eventHours: integer(value?.eventHours, 1, 168, 36),
    historyDepth: integer(value?.historyDepth, 1, 50, 5),
    similarity: decimal(value?.similarity, 0.7, 1, 0.86) };
}
export function normalizeNewspaperHomeSettings(value) {
  return {
    ...normalizeAcquisition(value),
    enableImages: value?.enableImages !== false,
    editorialRanking:['publisher','classic','chronological'].includes(value?.editorialRanking)?value.editorialRanking:'publisher',
    headlinesCount: integer(value?.headlinesCount, 1, 100, 3),
    leadsCount: integer(value?.leadsCount, 1, 100, 6),
    briefsCount: integer(value?.briefsCount, 1, 100, 12),
    hours: integer(value?.hours, 1, 168, 36),
    diversity: decimal(value?.diversity, 0, 1, 0.35),
    rankingWeight: decimal(value?.rankingWeight, 0, 1, 0.7),
    similarity: decimal(value?.similarity, 0.7, 1, 0.9),
    retentionDays: integer(value?.retentionDays,1,30,7),
    editionSchedule:['manual','daily','twice-daily'].includes(value?.editionSchedule)?value.editionSchedule:'manual',
  };
}
