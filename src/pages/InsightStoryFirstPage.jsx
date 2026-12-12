import React,{lazy,Suspense} from 'react';
import InsightStoryFirstReader from '../components/insight/InsightStoryFirstReader.jsx';
import {useStoryFirstPublication} from '../hooks/useStoryFirstPublication.js';
import {loadLazyRoute} from '../runtime/routeChunkRecovery.js';
const LegacyInsightPage=lazy(()=>loadLazyRoute(()=>import('./InsightPage.jsx').then(m=>({default:m.LegacyInsightPage}))));
const loading=<div className="page-container insight-page"><p role="status">Loading Insight publication…</p></div>;
export default function InsightStoryFirstPage(){
 const publication=useStoryFirstPublication();
 if(publication.manifest)return <InsightStoryFirstReader publication={publication}/>;
 if(publication.loading)return loading;
 return <Suspense fallback={loading}><LegacyInsightPage/></Suspense>;
}
