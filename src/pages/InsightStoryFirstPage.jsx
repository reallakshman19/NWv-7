import React,{lazy,Suspense,useState} from 'react';
import InsightStoryFirstReader from '../components/insight/InsightStoryFirstReader.jsx';
import {useStoryFirstPublication} from '../hooks/useStoryFirstPublication.js';
import {loadLazyRoute} from '../runtime/routeChunkRecovery.js';
const LegacyInsightPage=lazy(()=>loadLazyRoute(()=>import('./InsightPage.jsx').then(m=>({default:m.LegacyInsightPage}))));
const loading=<div className="page-container insight-page"><p role="status">Loading Insight publication…</p></div>;
export default function InsightStoryFirstPage(){
 const publication=useStoryFirstPublication();
 const [legacy,setLegacy]=useState(false);
 if(publication.manifest)return <InsightStoryFirstReader publication={publication}/>;
 if(publication.loading)return loading;
 if(legacy)return <Suspense fallback={loading}><LegacyInsightPage/></Suspense>;
 return <div className="page-container insight-page"><h2>Insight</h2><p role="status">The independent intelligence publication is currently unavailable. Other sections remain available.</p>{publication.error&&<p className="ib-meta">Publication recovery: {publication.error}</p>}<button type="button" onClick={publication.refresh}>Retry publication</button> <button type="button" onClick={()=>setLegacy(true)}>Open previous briefing mode</button></div>;
}
