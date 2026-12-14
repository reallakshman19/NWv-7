// Transport-independent decision logic; never turn arrival time into freshness.
export function corePublicationClock(snapshot) {
  const clock = Number(snapshot?.fetchedAt);
  if (!Number.isFinite(clock) || clock <= 0) return 0;
  return Math.min(clock, ...['topStories','world'].map(lane => {
    const meta = snapshot.sectionPublication?.[lane];
    if (!Array.isArray(snapshot.sections?.[lane]) || !snapshot.sections[lane].length) return 0;
    if (meta && meta.status !== 'fresh') return 0;
    const at = Number(meta ? meta.fetchedAt : clock);
    return Number.isFinite(at) && at > 0 ? at : 0;
  }));
}
export function needsLivePublication(snapshot, {mode,minutes}, now = Date.now()) {
  if (mode === 'live') return true;
  if (mode !== 'hybrid') return false;
  const at = corePublicationClock(snapshot);
  if(!at||!Number.isFinite(minutes)||at>now||now-at>=minutes*60000)return true;
  return Object.entries(snapshot.sectionPublication||{}).some(([lane,meta])=>{
    if(!snapshot.sections?.[lane]?.length&&meta.status!=='unavailable')return false;
    const stamp=Number(meta.fetchedAt);
    return meta.status!=='fresh'||!Number.isFinite(stamp)||stamp<=0||stamp>now||now-stamp>=minutes*60000;
  });
}
// null means all configured lanes; [] means no live work is needed.
export function overdueSectionTargets(snapshot,{mode,minutes},now=Date.now()){
 if(mode==='live')return null;
 if(mode!=='hybrid')return [];
 if(!snapshot||!Number.isFinite(minutes))return null;
 const lanes=new Set(['topStories','world',...Object.keys(snapshot.sections||{}),...Object.keys(snapshot.sectionPublication||{})]);
 return [...lanes].filter(lane=>{
   const meta=snapshot.sectionPublication?.[lane],at=Number(meta?.fetchedAt??snapshot.fetchedAt);
   return !snapshot.sections?.[lane]?.length||Boolean(meta&&meta.status!=='fresh')||!Number.isFinite(at)||at<=0||at>now||now-at>=minutes*60000;
 });
}
export function preservesLaneCoverage(primary,alternative){
  return Object.entries(primary?.sections||{}).every(([lane,items])=>{
    if(!Array.isArray(items)||!items.length)return true;
    const candidate=alternative?.sections?.[lane];
    const meta=alternative?.sectionPublication?.[lane];
    const a=Number(primary.sectionPublication?.[lane]?.fetchedAt??primary.fetchedAt);
    const b=Number(meta?.fetchedAt??alternative?.fetchedAt);
    return Array.isArray(candidate)&&candidate.length>0&&(!meta||meta.status==='fresh')&&b>=a;
  });
}
export function selectNewerPublication(primary, alternative) {
  if (!primary) return alternative;
  if (!alternative) return primary;
  const a = corePublicationClock(primary), b = corePublicationClock(alternative);
  // Never replace a healthy core with an incomplete edition; rank whole editions,
  // not individual cross-epoch lanes.
  return b > a && Number(alternative.fetchedAt) >= Number(primary.fetchedAt) && preservesLaneCoverage(primary,alternative) ? alternative : primary;
}
