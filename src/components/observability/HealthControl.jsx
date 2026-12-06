import React,{lazy,Suspense,useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {useLocation} from 'react-router-dom';
import {captureMode,getHealthProjection,subscribeHealthProjection} from '../../data/observability/runtime.js';
import {conditionLabel,healthSignature,routeHealthId} from '../../data/observability/healthView.js';
import HealthGlyph from './HealthGlyph.jsx';
import './observability.css';
const Inspector=lazy(()=>import('./HealthInspector.jsx'));
class InspectorBoundary extends React.Component{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<p role="alert">Diagnostic inspector could not load. Close and try again; the application remains available.</p>:this.props.children;}
}
export default function HealthControl(){
 const {pathname,key:locationKey}=useLocation(),page=routeHealthId(pathname);
 const snapshot=useCallback(()=>healthSignature(getHealthProjection(),page,captureMode()),[page]);
 const signature=useSyncExternalStore(subscribeHealthProjection,snapshot,snapshot);
 const [severity,code,activity,count]=signature.split('|');
 const [openedPath,setOpenedPath]=useState(null),dialog=useRef(null),trigger=useRef(null);
 const open=openedPath===locationKey;
 const close=()=>setOpenedPath(null);
 useEffect(()=>{
  if(!open)return;
  const node=dialog.current,button=trigger.current;
  if(node?.showModal&&!node.open)node.showModal();
  else node?.setAttribute('open','');
  return()=>{if(node?.open&&node.close)node.close();button?.focus();};
 },[open]);
 const label='Developer health: '+severity+' — '+conditionLabel(code)+(Number(count)?' · '+count+' affected dependencies':'');
 return <>
  <button ref={trigger} type="button" className="obs-health-control" data-testid="unified-health-control" aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpenedPath(locationKey)}>
   <HealthGlyph severity={severity} activity={activity==='1'} overdue={['FRESH-03','FRESH-04','FRESH-05'].includes(code)}/>
  </button>
  {open&&<dialog ref={dialog} className="obs-dialog" aria-labelledby="obs-dialog-title" onCancel={e=>{e.preventDefault();close();}} onClose={()=>close()}>
   <header className="obs-dialog-header"><h2 id="obs-dialog-title">Developer health</h2><button type="button" onClick={()=>close()} autoFocus aria-label="Close developer health">Close</button></header>
   <InspectorBoundary><Suspense fallback={<p role="status">Loading diagnostic inspector…</p>}><Inspector page={page}/></Suspense></InspectorBoundary>
  </dialog>}
 </>;
}
