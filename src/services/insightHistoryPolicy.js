import policy from '../../config/insight_history.json';
export const INSIGHT_HISTORY_HOURS=policy.historyHours;
export const INSIGHT_HISTORY_MS=INSIGHT_HISTORY_HOURS*3600000;
export const INSIGHT_RANK_INTERVAL_MS=policy.intervalHours*3600000;
export const INSIGHT_READER_DEFAULTS=Object.freeze({historyHours:policy.historyHours,readingSize:policy.readingSize,showImages:policy.showImages,summaryLimit:policy.summaryLimit,timelineLimit:policy.timelineLimit});
export const INSIGHT_HISTORY_OPTIONS=policy.historyOptionsHours;
export function insightReaderSettings(value){
 const p=value||{},d=INSIGHT_READER_DEFAULTS;
 return {historyHours:INSIGHT_HISTORY_OPTIONS.includes(p.historyHours)?p.historyHours:d.historyHours,
 readingSize:['compact','standard','large'].includes(p.readingSize)?p.readingSize:d.readingSize,
 showImages:typeof p.showImages==='boolean'?p.showImages:d.showImages,
 summaryLimit:[2,4].includes(p.summaryLimit)?p.summaryLimit:d.summaryLimit,
 timelineLimit:[1,3,5].includes(p.timelineLimit)?p.timelineLimit:d.timelineLimit};
}
