import React,{useEffect,useState,useSyncExternalStore} from 'react';
import {useSettings} from '../../context/SettingsContext.jsx';
import {chooseRetainedSections,getReadingPublicationRevision,subscribeReadingPublication} from '../../adapters/sectionsReadingFallback.js';
import {SECTIONS_DATA_SOURCE_STATUS_EVENT} from '../../utils/sectionsDataSource.js';
import {canReadBundledHomePublication,readBundledHomePublication} from './bundledPublication.js';
import {recordDiagnostic,recordOperation} from '../../data/diagnosticsStore.js';
import {filterEligibleSectionItems} from '../../services/rssAggregator.js';
import {getStorySourceFamily} from '../../services/topStories/topStoriesSourceIdentity.js';

const subscribeAuthority=listener=>{
  window.addEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT,listener);
  return ()=>window.removeEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT,listener);
};
function getLink(row) { return row.url || row.link || row.guid; }
export default function SectionsReadingFallback({top=false,world=false,retry,layout='classic',loading=false}) {
  const {settings} = useSettings();
  const [settledRevision,setSettledRevision] = useState(-1);
  const [revision,setRevision] = useState(0);
  const recheck=()=>{setRevision(value=>value+1);return retry?.();};
  const wants = top || world;
  const canRead=useSyncExternalStore(subscribeAuthority,canReadBundledHomePublication,()=>false);
  useEffect(() => {
    if (!wants || !canRead) return;
    const task = new AbortController();
    const start=() => void readBundledHomePublication(task.signal,5000,{bypassCache:revision>0}).then(() => {
      if (!task.signal.aborted) setSettledRevision(revision);
    });
    // Give the primary reader a head start without cancelling fallback I/O
    // when unrelated loading flags change.
    const hedge=setTimeout(start,750);
    return () => {clearTimeout(hedge);task.abort();};
  },[wants,revision,canRead]);
  if (!wants) return null;
  const checking = loading || (canRead && settledRevision !== revision);
  return <ReadingLanes {...{top,world,layout,settings}} loading={checking} retry={recheck}/>;
}
function ReadingLanes({top,world,retry,layout,loading,settings}) {
  // This component is mounted only when a reading lane is missing. It never
  // feeds the ranked edition, page readiness, or Breaking candidate pool.
  const [now,setNow] = useState(Date.now);
  useEffect(() => {const timer=setInterval(() => setNow(Date.now()),60000);return () => clearInterval(timer);},[]);
  useSyncExternalStore(subscribeReadingPublication,getReadingPublicationRevision,()=>0);
  const selected=chooseRetainedSections(null,now);
  const layoutPrefs=settings?.[layout];
  const blocked=new Set(layoutPrefs?.excludedPublishers || []);
  const accepted=(lane, requested) => requested && settings?.sections?.[lane]?.enabled !== false
    && (lane !== 'world' || !Array.isArray(layoutPrefs?.sections) || layoutPrefs.sections.includes('world'));
  const rows=lane => {
    const candidate=selected[lane];
    if (!candidate) return [];
    return filterEligibleSectionItems(candidate.items,lane,settings || {},settings?.newsSources,candidate.at)
      .filter(row => !blocked.has(getStorySourceFamily(row))).slice(0,settings?.sections?.[lane]?.count || 5);
  };
  return [['topStories','Top Stories',top],['world','World',world]].map(([lane,label,requested]) =>
    accepted(lane,requested)?<ReadingLane key={lane} {...{lane,label,layout,loading,retry}} candidate={selected[lane]}
      items={rows(lane)}/>:null);
}
function ReadingLane({candidate,items,lane,label,layout,loading,retry}) {
  const receipt=items.length ? {lane,layout,at:candidate.at,source:candidate.source,stale:candidate.stale,contentHash:candidate.contentHash,count:items.length}:null;
  const key=JSON.stringify(receipt);
  useEffect(() => {
    const info=JSON.parse(key);
        if (info) {
      const trace=recordOperation({moduleId:'sections',operation:'reading-fallback',stage:'render',scopeId:info.lane,
        outcome:'partial',usable:true,coverage:'partial',delivery:'retained',producerTimestamp:info.at,
        reasonCodes:['REC-06'],metrics:{outputCount:info.count}});
      recordDiagnostic({datasetId:'sections',event:'sections.reading_fallback',severity:info.stale?'warn':'info',
        message:'Reading-only Sections snapshot displayed',details:{...info,traceId:trace?.traceId||null}});
    }
  },[key]);
  return <section className="modern-card home-section-recovery" aria-label={label+' reading fallback'}>
    <h2>{label}</h2>
    {items.length ? <>
      <p role="status">{candidate.stale?'Refresh delayed':'Showing last available snapshot'} · Last updated <time dateTime={new Date(candidate.at).toISOString()}>{new Date(candidate.at).toLocaleString()}</time></p>
      <ul>{items.map((row,index)=><li key={getLink(row)+'|'+index}><a href={getLink(row)} target="_blank" rel="noopener noreferrer">{row.title||row.headline}</a></li>)}</ul>
    </> : <p role="status">{loading ? "Checking for " + label.toLowerCase() + "…" : "No usable " + label.toLowerCase() + " snapshot. Try refreshing."}</p>}
    <button type="button" onClick={retry} disabled={loading}>{loading?'Checking for updates':'Retry '+label}</button>
  </section>;
}
