import React from 'react';
const actions=[{name:'Timeline',label:'Timeline'},{name:'Perspectives',label:'Angles'},{name:'Sources',label:'Sources'}];
function ActionIcon({name}){
 return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 {name==='Timeline'?<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>:name==='Perspectives'?<><path d="M3 4h13v10H9l-4 4v-4H3z"/><path d="M18 9h3v10h-4l-3 2v-4"/></>:<><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/></>}
 </svg>;
}
export default function InsightReaderActions({view,setView}){
 return <div className="ib-reader-actions" role="group" aria-label="More story information">
  {actions.map(({name,label})=><button key={name} type="button" aria-label={name} aria-expanded={view===name} aria-controls="ib-expanded-information" onClick={()=>setView(view===name?'Overview':name)}>
   <ActionIcon name={name}/><span>{label}</span><span aria-hidden="true">{view===name?'▴':'▾'}</span>
  </button>)}
 </div>;
}
