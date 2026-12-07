import {subscribePageActions,getPageActions} from './pageHealthActions.js';
import {getSectionsDataSourceRuntimeStatus,SECTIONS_DATA_SOURCE_STATUS_EVENT} from '../../utils/sectionsDataSource.js';
import React,{useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Link} from 'react-router-dom';
import {captureMode,setCaptureMode,getHealthProjection,subscribeHealthProjection,getDispatchSnapshot,subscribeDispatchStatus,subscribeCaptureMode,refreshHealthProjection,flushReceipts,requestDiagnosticHistory} from '../../data/observability/runtime.js';
import {applicationHealth,conditionLabel,observabilityHealth,selectHealthView} from '../../data/observability/healthView.js';
import {MODULE_IDS} from '../../data/observability/policies.js';
import {searchDiagnosticHistory,queryDiagnosticAggregates,exportDiagnosticArchive,verifyDiagnosticArchive} from '../../data/observability/historyClient.js';
import HealthGlyph from './HealthGlyph.jsx';
import {scopeRoster,currentScopeRow} from '../../data/observability/scopeRoster.js';
import {scopeSelectionStore,scopedPageHealth,matchesSelectedScope} from '../../data/observability/scopeSelection.js';
import './observability.css';
const subscribeAuthority=listener=>{window.addEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT,listener);return()=>window.removeEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT,listener);};
const authoritySnapshot=()=>JSON.stringify(getSectionsDataSourceRuntimeStatus()||null);
const emptyFilters={dimension:'module',value:'main',from:'',to:''};
const fmt=n=>Number.isFinite(n)?new Date(n).toLocaleString():'—';
const json=value=>JSON.stringify(value,null,2);
const errorText=e=>String(e?.message||'Diagnostic operation unavailable').slice(0,160);
function HealthLine({label,value}){
 return <div className="obs-status-line"><HealthGlyph severity={value.severity} activity={value.activity}/><strong>{label}: {value.severity}</strong><span>{conditionLabel(value.condition)}</span></div>;
}
function OperationRows({rows,onTrace,onIncident,onScope}){
 return <div className="obs-table-wrap"><table><thead><tr><th>Module / operation</th><th>Scope / provider</th><th>Condition</th><th>Last observation</th><th>History</th></tr></thead><tbody>
 {rows.map(row=><tr key={row.key||row.moduleId}><td>{row.moduleId}<br/>{row.operation||'No observation'}</td><td>{row.scopeId||'—'}<br/>{row.providerId||''}</td><td>{row.historical?'Historical · ':''}{row.severity} · {conditionLabel(row.condition)}{row.activity?' · active':''}{row.overdue?' · overdue':''}<br/>{row.phase||''}</td><td>{fmt(row.lastAttemptAt)}<br/>Last success {fmt(row.lastSuccessAt)}</td><td>{row.incident?.id?<button type="button" onClick={()=>onIncident(row.incident.id)}>Incident</button>:null}{row.traceId?<button type="button" onClick={()=>onTrace(row.traceId)}>Trace</button>:null}{row.scopeId&&<button type="button" onClick={()=>onScope(row.moduleId+'|'+row.scopeId)}>Scope history</button>}</td></tr>)}
 </tbody></table></div>;
}
export default function HealthInspector({page='data-health',embedded=false,onClose}){
 const pageActions=useSyncExternalStore(subscribePageActions,getPageActions,getPageActions).filter(action=>action.page===page);
 const projection=useSyncExternalStore(subscribeHealthProjection,getHealthProjection,getHealthProjection);
 const authority=JSON.parse(useSyncExternalStore(subscribeAuthority,authoritySnapshot,()=> 'null'));
 const worker=useSyncExternalStore(subscribeDispatchStatus,getDispatchSnapshot,getDispatchSnapshot);
 const [tab,setTab]=useState('current'),[scope,setScope]=useState('page'),[filters,setFilters]=useState(emptyFilters),[result,setResult]=useState(null),[selected,setSelected]=useState(null),[aggregates,setAggregates]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[archiveReport,setArchiveReport]=useState(null),[captureScope,setCaptureScope]=useState(''),[progress,setProgress]=useState(null);
 const [recovered,setRecovered]=useState(null);
 const [retention,setRetention]=useState(null),[retentionBytes,setRetentionBytes]=useState(null);
 const abort=useRef(null),active=useRef(false),serial=useRef(false);
 useEffect(()=>{active.current=true;refreshHealthProjection();return()=>{active.current=false;abort.current?.abort();};},[]);
 const captureSnapshot=useCallback(()=>captureMode(captureScope||undefined),[captureScope]);
 const capture=useSyncExternalStore(subscribeCaptureMode,captureSnapshot,captureSnapshot);
 async function run(action){
  if(serial.current)return;serial.current=true;const controller=new AbortController();abort.current=controller;setBusy(true);setMessage('');setProgress(null);
  try{await action(controller.signal);}catch(e){if(active.current)setMessage(controller.signal.aborted?'Cancelled':errorText(e));}
  finally{serial.current=false;abort.current=null;if(active.current)setBusy(false);}
 }
 const selectionSnapshot=useCallback(()=>scopeSelectionStore.get(page),[page]);
 const selection=useSyncExternalStore(scopeSelectionStore.subscribe,selectionSnapshot,()=>null);
 const roster=useSyncExternalStore(scopeRoster.subscribe,scopeRoster.getSnapshot,scopeRoster.getSnapshot);
 const pageHealth=selectHealthView(projection,page,captureMode(),selection,roster);
 const modules=scopedPageHealth(projection,page,selection,roster)?.dependencies?.map(x=>x.moduleId)||[];
 const activeOperations=(projection?.operations||[]).filter(row=>scope==='all'||scope==='retired'&&!currentScopeRow(row,roster)||scope==='page'&&currentScopeRow(row,roster)&&(row.operation==='route-render'?row.scopeId===page:modules.includes(row.moduleId)&&matchesSelectedScope(row,selection))||scope==='diagnostics'&&row.moduleId==='diagnostics');
 const operations=scope==='retired'?[...activeOperations,...(projection?.scopeRetirement?.recent||[]).filter(row=>!activeOperations.some(x=>x.key===row.key))]:activeOperations;
 function currentDiagnosticJson(){return json({schemaVersion:1,kind:'current-health-projection',evaluatedAt:projection?.evaluatedAt??null,page,scope,capture:captureMode(),pageHealth,workerHealth:observabilityHealth(worker,projection),operations});}
 async function copyCurrent(){try{await navigator.clipboard.writeText(currentDiagnosticJson());setMessage('Current diagnostics copied.');}catch{setMessage('Clipboard unavailable; use Download current JSON.');}}
 function downloadCurrent(){const url=URL.createObjectURL(new Blob([currentDiagnosticJson()],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='newsweather-current-health.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function search(nextFilters=filters,before=null){return run(async signal=>{
  const from=nextFilters.from?new Date(nextFilters.from).getTime():undefined,to=nextFilters.to?new Date(nextFilters.to).getTime():undefined;
  if(Number.isFinite(from)&&Number.isFinite(to)&&from>to)throw Error('Start must precede end');
  const query={dimension:nextFilters.dimension||undefined,value:nextFilters.dimension?nextFilters.value.trim():undefined,from,to,before,limit:8};
  const response=await searchDiagnosticHistory(query,{signal});if(active.current){setResult(response);setSelected(null);setMessage(response.rows.length?'':'No retained matching segments.');}
 });}
 function investigate(dimension,value){if(serial.current)return;const next={...emptyFilters,dimension,value};setFilters(next);setTab('history');void search(next);}
 const onIncident=id=>investigate('incident',id),onTrace=id=>investigate('trace',id),onScope=id=>investigate('scope',id);
 function exportArchive(){void run(async signal=>{
  flushReceipts();const report=await exportDiagnosticArchive({signal,onProgress:p=>active.current&&setProgress(p)});
  if(!active.current||signal.aborted)return;
  const url=URL.createObjectURL(report.blob);
  const a=document.createElement('a');a.href=url;a.download='newsweather-diagnostic-journal-'+new Date().toISOString().slice(0,10)+'.jsonl';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  setArchiveReport(report.summary);setMessage('Retained journal exported. Buffered observations may not be included.');
 });}
 function verifyFile(file,restore=false){if(!file)return;void run(async signal=>{const report=await verifyDiagnosticArchive(file,{signal,restore,onProgress:p=>active.current&&setProgress(p)});if(active.current){setArchiveReport(report);setMessage(restore?(report.recovery?.restored?'Recovered archive saved separately from live health.':'No recoverable segments; previous recovered copy retained.'):'Archive checked without changing the live journal.');}});}
 return <div className="obs-inspector">
 <div className="obs-toolbar" role="group" aria-label="Diagnostic view">
 {['current','history','trends','archive','capture'].map(id=><button key={id} type="button" aria-pressed={tab===id} disabled={busy} onClick={()=>{setTab(id);setMessage('');}}>{id[0].toUpperCase()+id.slice(1)}</button>)}
 {!embedded&&<Link to="/data-health">Data Health</Link>}
 </div>
 {message&&<p role="status">{message}</p>}
 {busy&&<div className="obs-status-line"><span role="status">Working on diagnostic history…</span><button type="button" onClick={()=>abort.current?.abort()}>Cancel</button></div>}
 {tab==='current'&&<section>
 <HealthLine label={'Page · '+page} value={pageHealth}/>
 {!!pageActions.length&&<div className="obs-toolbar" aria-label="Page diagnostic actions">{pageActions.map(action=><button type="button" key={action.id} onClick={()=>{onClose?.();action.run();}}>{action.label}</button>)}</div>}
 {selection&&<p className="obs-muted">Selected scope: {Object.entries(selection.filters).map(([id,values])=>id+': '+(values.join(', ')||'none')).join(' · ')}. Other scopes remain available under All observed modules.</p>}
 <HealthLine label="Observed application" value={applicationHealth(projection,roster)}/>
 <HealthLine label="Diagnostic worker" value={observabilityHealth(worker,projection)}/>
 {authority&&<details><summary>Sections acquisition authority</summary><p data-testid="sections-authority-evidence">Effective: {authority.effective||'unknown'} · Requested: {authority.requested||'unknown'} · Fallback: {authority.fallback?'yes':'no'} · Failure: {authority.failed?'yes':'no'}</p>{authority.fallbackReason&&<p>Reason: {authority.fallbackReason}</p>}</details>}
 <p className="obs-muted">Application health is based on observed modules; unvisited or uninstrumented functions may be unknown. Worker history is separate from operational health.</p>
 <p className="obs-muted">A separate warning marker on the navigation icon indicates diagnostic worker, storage or history loss, not a provider outage.</p>
 <p>Workload: {worker.workload||'not observed'} · Queued: {worker.queued||0} · Pending journal: {worker.workerPending||0} · Unpersisted: {worker.unpersisted||0} · Pending gap: {worker.dropped||0} · Total delivery loss: {worker.totalDropped||0} · Projection omissions: {projection?.projectionOverflow||0}</p>
 <p>Incident continuity: {projection?.continuity?.state||'not observed'} · Shared checkpoint read: {fmt(projection?.continuity?.checkpointReadAt)} · Last committed checkpoint: {fmt(projection?.continuity?.checkpointAt)}</p>
 <label>Operation scope<select value={scope} onChange={e=>setScope(e.target.value)}><option value="page">Current page</option><option value="all">All observed modules</option><option value="retired">Inactive / unselected roster history</option><option value="diagnostics">Diagnostics</option></select></label>
 <div className="obs-toolbar"><button type="button" onClick={refreshHealthProjection}>Re-evaluate local health</button><button type="button" onClick={copyCurrent}>Copy current JSON</button><button type="button" onClick={downloadCurrent}>Download current JSON</button></div>
 {scope==='retired'&&<p className="obs-muted">Registry entries reclaimed: {projection?.scopeRetirement?.retiredCount||0}. Recent retirement preview is bounded to {projection?.scopeRetirement?.limit||32} rows. Use scope history or journal search for retained receipts; no recovery is implied by retirement.</p>}
 {operations.length?<OperationRows rows={operations} onTrace={onTrace} onIncident={onIncident} onScope={onScope}/>:<p>No operation receipts for this scope yet.</p>}
 {!!projection?.historicalIncidents?.length&&<details><summary>Prior-session incidents ({projection.historicalIncidents.length})</summary>{projection.historicalIncidents.map(row=><p key={row.key}>{row.moduleId} · {row.operation} · {row.incident.state} · {fmt(row.lastObservedAt)} <button type="button" onClick={()=>onIncident(row.incident.id)}>Timeline</button></p>)}</details>}
 </section>}
 {tab==='history'&&<section><h3>Retained history</h3>
 <form className="obs-inspector" onSubmit={e=>{e.preventDefault();void search();}}>
 <label>Search by<select value={filters.dimension} onChange={e=>setFilters(f=>({...f,dimension:e.target.value,value:''}))}>{['','module','provider','trace','run','session','operation','condition','incident','scope'].map(x=><option key={x} value={x}>{x||'All segments'}</option>)}</select></label>
 {filters.dimension&&<label>Exact identifier<input required value={filters.value} maxLength={192} onChange={e=>setFilters(f=>({...f,value:e.target.value}))}/></label>}
 <div className="obs-toolbar"><label>Committed from<input type="datetime-local" value={filters.from} onChange={e=>setFilters(f=>({...f,from:e.target.value}))}/></label><label>To<input type="datetime-local" value={filters.to} onChange={e=>setFilters(f=>({...f,to:e.target.value}))}/></label></div>
 <button disabled={busy} type="submit">Search journal</button></form>
 {result&&<><p className="obs-muted">Index: {result.indexComplete?'backfill complete':'backfill incomplete'} · time basis: segment commit{result.incidentIndexCoverage?' · incident links: post-upgrade only':''}</p>
 <div className="obs-table-wrap"><table><thead><tr><th>Committed</th><th>Segment</th><th>Matched / total</th><th/></tr></thead><tbody>{result.rows.map(row=><tr key={row.segment.id}><td>{fmt(row.segment.createdAt)}</td><td>{row.segment.id}</td><td>{row.matchingEventIds?.length??'—'} / {row.segment.events.length}</td><td><button type="button" onClick={()=>setSelected(row)}>Inspect</button></td></tr>)}</tbody></table></div>
 {result.next&&<button type="button" disabled={busy} onClick={()=>search(filters,result.next)}>Next page</button>}
 {selected&&<details open><summary>Segment {selected.segment.ordinal} — matching events and context</summary><pre>{json({matchingEventIds:selected.matchingEventIds,transitions:selected.incidentTransitions,segment:selected.segment})}</pre></details>}</>}
 </section>}
 {tab==='trends'&&<section><h3>Committed observation counts</h3><p className="obs-muted">Post-upgrade data only. Counts are observations, not unique incidents or a quality score.</p><div className="obs-toolbar">{['hour','day'].map(period=><button key={period} type="button" disabled={busy} onClick={()=>run(async signal=>{const data=await queryDiagnosticAggregates({period,limit:100},{signal});if(active.current)setAggregates(data);})}>{period==='hour'?'Hourly':'Daily'}</button>)}</div>
 {aggregates&&<><p>{aggregates.truncated?'Results limited.':'Returned buckets'}: {aggregates.rows.length}</p><div className="obs-table-wrap"><table><thead><tr><th>Period</th><th>Module</th><th>Count</th><th>Failed</th><th>Partial</th><th>Unknown</th><th>Mean ms</th></tr></thead><tbody>{aggregates.rows.map(x=><tr key={x.id}><td>{fmt(x.bucketAt)}</td><td>{x.moduleId}</td><td>{x.count}</td><td>{x.failed}</td><td>{x.partial}</td><td>{x.unknown}</td><td>{x.timed?Math.round(x.durationMs/x.timed):'—'}</td></tr>)}</tbody></table></div></>}
 </section>}
 {tab==='archive'&&<section><h3>Local JSONL archive</h3><p>Export retained records and verify a local file. Verification is read-only. Historical restoration retains readable segments separately and never overwrites live history. A hash chain is not independent authentication.</p>
 <button type="button" disabled={busy} onClick={exportArchive}>Export retained journal</button>
 <label>Verify archive<input type="file" accept=".jsonl,.ndjson,application/x-ndjson" disabled={busy} onChange={e=>{verifyFile(e.target.files?.[0]);e.target.value='';}}/></label>
 <label>Restore historical copy (replaces previous recovered copy, max 20 MiB)<input type="file" accept=".jsonl,.ndjson,application/x-ndjson" disabled={busy} onChange={e=>{verifyFile(e.target.files?.[0],true);e.target.value='';}}/></label>
 <button type="button" disabled={busy} onClick={()=>run(async signal=>{const value=await requestDiagnosticHistory('recovered-history',{limit:8},{signal});if(active.current)setRecovered(value);})}>Browse recovered history</button>
 {recovered&&<><p>{recovered.archive?'Recovered segments: '+recovered.archive.restored+' · omitted: '+recovered.archive.omitted:'No recovered archive'}</p>{recovered.rows.map(row=><details key={row.ordinal}><summary>{fmt(row.segment.createdAt)} · {row.segment.id} · {row.integrity}</summary><pre>{json(row.segment)}</pre></details>)}{recovered.next&&<button type="button" disabled={busy} onClick={()=>run(async signal=>{const value=await requestDiagnosticHistory('recovered-history',{after:recovered.next,limit:8},{signal});if(active.current)setRecovered(value);})}>Next recovered page</button>}</>}
 {progress&&<p role="status">{progress.bytes!=null?Math.round(progress.bytes/1024)+' KiB exported':progress.lines+' lines reviewed'}</p>}
 {archiveReport&&<pre>{json(archiveReport)}</pre>}
 <p className="obs-muted">Default policy: seven-day segments; 90-day aggregate/checkpoint history; journal payload target 50 MiB, hard limit 100 MiB. Expired daily session metadata is compacted after all its segments are pruned and the 90-day metadata window passes. These are not total browser quota guarantees.</p>
 </section>}
 {tab==='capture'&&<section><h3>Diagnostic capture</h3><label>Scope<select value={captureScope} onChange={e=>setCaptureScope(e.target.value)}><option value="">Global</option>{MODULE_IDS.map(id=><option key={id}>{id}</option>)}</select></label>
 <label>Capture level<select value={capture} onChange={e=>setCaptureMode(e.target.value,captureScope||null)}>{['off','summary','detailed','full'].map(id=><option key={id}>{id}</option>)}</select></label>
 <p>Summary is the default. Detailed and Full Trace collect bounded decision rows. Full Trace expires after 30 minutes. Session-only settings; reload resets capture preferences. Turning capture off stops new history recording, not live health or existing history inspection.</p>
 <h3>Local journal retention</h3>
 <button type="button" disabled={busy} onClick={()=>run(async()=>{const value=await requestDiagnosticHistory('retention-get');if(active.current){setRetention(value.policy);setRetentionBytes(value.payloadBytes);}})}>Read current policy</button>
 {retention&&<><label>Retain segments (1–30 days)<input type="number" min="1" max="30" value={retention.days} onChange={e=>setRetention(p=>({...p,days:e.target.value}))}/></label><label>Target payload (5–100 MiB)<input type="number" min="5" max="100" value={retention.targetMiB} onChange={e=>setRetention(p=>({...p,targetMiB:e.target.value}))}/></label><label>Hard payload limit (10–100 MiB)<input type="number" min="10" max="100" value={retention.hardMiB} onChange={e=>setRetention(p=>({...p,hardMiB:e.target.value}))}/></label><p>Current retained payload: {(retentionBytes/1048576).toFixed(2)} MiB. Lowering retention can remove old records during idle maintenance; export history first if needed. Application operations are unaffected.</p><button type="button" disabled={busy} onClick={()=>run(async()=>{const value=await requestDiagnosticHistory('retention-set',retention);if(active.current){setRetention(value.policy);setRetentionBytes(value.payloadBytes);setMessage('Retention policy saved. Cleanup runs in bounded idle batches.');}})}>Save retention policy</button></>}
 <p className="obs-muted">No Cloudflare diagnostic storage. No additional provider calls. Restored archives remain isolated from live health. Aggregate and checkpoint age remains 90 days.</p>
 </section>}
 </div>;
}
