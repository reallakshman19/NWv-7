import {healthVisibility} from '../../data/observability/visibilityPreference.js';
import React,{lazy,Suspense,useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {useLocation} from 'react-router-dom';
import {captureMode,getHealthProjection,subscribeHealthProjection,getDispatchSnapshot,subscribeHealthStatus} from '../../data/observability/runtime.js';
import {conditionLabel,healthSignature,routeHealthId} from '../../data/observability/healthView.js';
import HealthGlyph from './HealthGlyph.jsx';
import Overview from './HealthOverview.jsx';
import {scopeRoster} from '../../data/observability/scopeRoster.js';
import {scopeSelectionStore} from '../../data/observability/scopeSelection.js';
import {isModuleLoadFailure} from '../../runtime/routeChunkRecovery.js';
import './observability.css';
// Quick Health is part of the app shell. Only the deeper console is on demand.
const Inspector=lazy(()=>import('./HealthInspector.jsx'));
function subscribeHealthIndicator(listener){const a=subscribeHealthProjection(listener),b=subscribeHealthStatus(listener),c=scopeSelectionStore.subscribe(listener),d=scopeRoster.subscribe(listener);return()=>{a();b();c();d();};}
class InspectorBoundary extends React.Component{
 state={error:null};
 static getDerivedStateFromError(error){return {error};}
 render(){return this.state.error?this.props.fallback(isModuleLoadFailure(this.state.error)):this.props.children;}
}
function HealthSummaryFallback({severity,code,count,workerWarning,assetFailed}){
 return <div className="obs-quick">
  <p role="alert">{assetFailed?'Health details could not load. Reload the app to fetch its current files.':'Health details could not be displayed. The current status is still available.'}</p>
  <dl className="obs-facts">
   <dt>Current page</dt><dd>{severity}</dd>
   <dt>Condition</dt><dd>{conditionLabel(code)}</dd>
   <dt>Affected dependencies</dt><dd>{Number(count)||0}</dd>
   {workerWarning&&<><dt>Diagnostics warning</dt><dd>{conditionLabel(workerWarning)}</dd></>}
  </dl>
  {assetFailed&&<button type="button" onClick={()=>window.location.reload()}>Reload app</button>}
 </div>;
}
export default function HealthControl(){const visible=useSyncExternalStore(healthVisibility.subscribe,healthVisibility.get,()=>true);return visible?<HealthControlInner/>:null;}
function HealthControlInner(){
 const {pathname,key:locationKey}=useLocation(),page=routeHealthId(pathname);
 const snapshot=useCallback(()=>healthSignature(getHealthProjection(),page,captureMode(),getDispatchSnapshot(),scopeSelectionStore.get(page),scopeRoster.getSnapshot()),[page]);
 const [severity,code,activity,count,workerWarning]=useSyncExternalStore(subscribeHealthIndicator,snapshot,snapshot).split('|');
 const [panel,setPanel]=useState(null),trigger=useRef(null),closeButton=useRef(null);
 const embedded=page==='data-health',open=!embedded&&panel?.path===locationKey,full=open&&panel.full;
 const close=useCallback(()=>{setPanel(null);trigger.current?.focus();},[setPanel]);
 useEffect(()=>{if(!open)return;closeButton.current?.focus();const handler=e=>{if(e.key==='Escape'){e.preventDefault();close();}};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[open,close]);
 const label='Developer health: current page '+severity+' — '+conditionLabel(code)+(Number(count)?' · '+count+' affected dependencies':'')+(workerWarning?' · Diagnostics warning: '+conditionLabel(workerWarning):'');
 return <>
 <button ref={trigger} type="button" className="obs-health-control" data-testid="unified-health-control" aria-label={label} title={label} aria-haspopup={embedded?undefined:'dialog'} aria-expanded={embedded?undefined:open} onClick={()=>{if(embedded){const target=document.getElementById('operations-console-page');target?.focus({preventScroll:true});target?.scrollIntoView({block:'start'});return;}if(open)close();else setPanel({path:locationKey,full:false});}}>
 <HealthGlyph severity={severity} diagnosticsWarning={!!workerWarning} activity={activity==='1'} overdue={['FRESH-03','FRESH-04','FRESH-05'].includes(code)}/>{Number(count)>0&&<span className="obs-icon-count" aria-hidden="true">{Number(count)>9?'9+':count}</span>}
 </button>
 {open&&createPortal(<aside role="dialog" aria-modal="false" aria-labelledby="obs-dialog-title" className={'obs-floating '+(full?'obs-console-window':'obs-quick-window')}>
 <header className="obs-dialog-header"><h2 id="obs-dialog-title">Developer health</h2><div className="obs-toolbar">{full&&<button onClick={()=>setPanel({path:locationKey,full:false})}>Quick view</button>}<button ref={closeButton} type="button" onClick={close} aria-label="Close developer health">Close</button></div></header>
 <InspectorBoundary key={full?'full':'quick'} fallback={assetFailed=><HealthSummaryFallback {...{severity,code,count,workerWarning,assetFailed}}/>}><Suspense fallback={<p role="status">Loading diagnostics…</p>}>{full?<Inspector page={page} initialScope={panel.scope} initialRow={panel.row} onClose={close}/>:<Overview page={page} onClose={close} onOpen={(scope,row)=>setPanel({path:locationKey,full:true,scope,row})}/>}</Suspense></InspectorBoundary>
 </aside>,document.body)}
 </>;
}
