import React,{useState,useSyncExternalStore,useMemo} from 'react';
import {Link} from 'react-router-dom';
import {refreshHealthProjection} from '../../data/observability/runtime.js';
import {conditionLabel,observabilityHealth} from '../../data/observability/healthView.js';
import {scopeRoster} from '../../data/observability/scopeRoster.js';
import {scopeSelectionStore} from '../../data/observability/scopeSelection.js';
import {makeConsoleModel,moduleLabel,operationLabel,scopeLabel} from '../../data/observability/consoleModel.js';
import {useHealthData} from './consoleHooks.js';
import HealthGlyph from './HealthGlyph.jsx';
export function HealthPill({row}){return <span className="obs-pill"><HealthGlyph severity={row.severity} activity={row.activity}/>{row.severity}</span>;}
export function IssueRow({row,onClick}){return <button className="obs-issue" type="button" onClick={onClick}><HealthGlyph severity={row.severity}/><span><strong>{moduleLabel(row.moduleId)} · {operationLabel(row.operation)}</strong><small>{scopeLabel(row)} · {conditionLabel(row.condition)}</small></span><span aria-hidden="true">›</span></button>;}
export default function HealthOverview({page,onOpen,onClose}){
 const {projection,worker}=useHealthData(),[scope,setScope]=useState('page');
 const roster=useSyncExternalStore(scopeRoster.subscribe,scopeRoster.getSnapshot,scopeRoster.getSnapshot);
 const selection=useSyncExternalStore(scopeSelectionStore.subscribe,()=>scopeSelectionStore.get(page),()=>null);
 const model=useMemo(()=>makeConsoleModel(projection,page,selection,roster,scope),[projection,page,selection,roster,scope]);
 const diagnostic=observabilityHealth(worker,projection);
 return <div className="obs-quick">
 <div className="obs-switch" role="group" aria-label="Health scope"><button aria-pressed={scope==='page'} onClick={()=>setScope('page')}>Current page</button><button aria-pressed={scope==='all'} onClick={()=>setScope('all')}>Application</button></div>
 <div className="obs-counts">{['critical','major','degraded'].map(key=><div key={key}><strong className={'obs-glyph--'+key}>{model.counts[key]}</strong><small>{key==='degraded'?'Warnings':key}</small></div>)}</div>
 <p className="obs-muted">{model.counts.unknown} unobserved modules · {model.counts.healthy} observed healthy</p><h3>Active issues</h3>{model.issues.length?model.issues.slice(0,5).map(row=><IssueRow key={row.incident?.id||row.key||row.moduleId} row={row} onClick={()=>onOpen(scope,row)}/>):<p className="obs-muted">{model.observed?'No faults in observed dependencies. Unknown modules are not verified healthy.':'No observations yet.'}</p>}
 {model.issues.length>5&&<button onClick={()=>onOpen(scope)}>View all {model.issues.length} issues</button>}
 <div className="obs-worker-strip"><HealthPill row={diagnostic}/><span>Worker · {worker.workload||'not observed'}<small>{worker.storage?.retained||0} session receipts · {worker.storage?.uploaded||0} published</small></span></div>
 <div className="obs-toolbar"><button onClick={refreshHealthProjection}>Refresh health</button><button className="obs-primary" onClick={()=>onOpen(scope)}>Operations console</button></div>
 <Link onClick={onClose} to="/data-health">Open full page</Link>
 </div>;
}
