// Keep the configured window unless no dated reports are available within it.
// Older content remains explicitly identified and its real timestamp preserved.
export function resolveReadingWindow(rows,preferences,now){
  const stamps=rows.filter(row=>Number.isFinite(row.publishedAt)&&row.publishedAt>0).map(row=>row.publishedAt);
  const newest=stamps.length?Math.max(...stamps):null;
  const requested=preferences.hours;
  if(!newest||newest>=now-requested*3600000||newest<now-168*3600000)return {preferences,olderSince:null};
  const hours=Math.min(168,Math.max(requested,Math.ceil((now-newest)/3600000)+requested));
  return {preferences:{...preferences,hours},olderSince:newest};
}
export function firstReadingRows(rows,preferences,now,limit=16){
  return rows.filter(row=>row.publishedAt==null||row.publishedAt>=now-preferences.hours*3600000).slice(0,limit);
}
