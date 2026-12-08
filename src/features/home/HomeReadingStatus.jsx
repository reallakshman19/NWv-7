import React,{useEffect} from 'react';

import {recordDiagnostic} from '../../data/diagnosticsStore.js';
export default function HomeReadingStatus({loading,processing,at,warnings=[],processingWarning,extraWarning,label,delivery,showingPreview,olderSince,visibleCount=0}){
  const messages=[...new Set([...warnings,processingWarning,extraWarning].filter(Boolean))];
  const lead=processingWarning||messages[0];
  const retained=delivery?.kind==='retained-publication';
  const cached=delivery?.kind==='device-cache';
  const sourceAt=Number(delivery?.fetchedAt)||0;
  const readingOnly=retained&&sourceAt>0&&delivery.readingOnly===true;
  const scope=label==='edition'?'newspaper':'timeline';
  useEffect(()=>{
    if(!retained || !sourceAt || visibleCount<1)return;
    recordDiagnostic({datasetId:'sections',event:'sections.reading_fallback',severity:readingOnly?'warn':'info',
      message:'Retained Sections publication displayed',details:{lane:scope,layout:scope,at:sourceAt,stale:readingOnly,source:'bundled',count:visibleCount}});
  },[retained,sourceAt,readingOnly,scope,visibleCount]);
  const receiveLabel=at?'Received '+new Date(at).toLocaleTimeString():'Waiting for reports';
  const status=showingPreview?'Showing first available reports · organizing '+label+'…':loading?'Updating '+label+'…':processing?'Organizing '+label+'…':receiveLabel;
  return <div className="home-reading-status">
    <span role="status">{status}</span>
    {retained&&<p data-home-retained-publication>{readingOnly?'Refresh delayed · Last updated':'Last available publication'}{delivery.fetchedAt?' · '+new Date(delivery.fetchedAt).toLocaleString():''} · checking for updates</p>}
    {cached&&<p>Showing reports saved on this device</p>}
    {olderSince&&<p data-home-older-reports>No dated reports in the selected time window. Showing older reports, latest from {new Date(olderSince).toLocaleString()}.</p>}
    {messages.length>0&&<details><summary>{lead}{messages.length>1?' · '+(messages.length-1)+' more':''}</summary>{messages.filter(message=>message!==lead).map(message=><p key={message}>{message}</p>)}</details>}
  </div>;
}
