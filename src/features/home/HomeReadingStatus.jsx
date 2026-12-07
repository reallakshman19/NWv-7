import React from 'react';
export default function HomeReadingStatus({loading,processing,at,warnings=[],processingWarning,extraWarning,label,delivery,showingPreview,olderSince}){
  const messages=[...new Set([...warnings,processingWarning,extraWarning].filter(Boolean))];
  const lead=processingWarning||messages[0];
  const retained=delivery?.kind==='retained-publication';
  const cached=delivery?.kind==='device-cache';
  const receiveLabel=at?'Received '+new Date(at).toLocaleTimeString():'Waiting for reports';
  const status=showingPreview?'Showing first available reports · organizing '+label+'…':loading?'Updating '+label+'…':processing?'Organizing '+label+'…':receiveLabel;
  return <div className="home-reading-status">
    <span role="status">{status}</span>
    {retained&&<p data-home-retained-publication>Last available publication{delivery.fetchedAt?' · '+new Date(delivery.fetchedAt).toLocaleString():''} · checking for updates</p>}
    {cached&&<p>Showing reports saved on this device</p>}
    {olderSince&&<p data-home-older-reports>No dated reports in the selected time window. Showing older reports, latest from {new Date(olderSince).toLocaleString()}.</p>}
    {messages.length>0&&<details><summary>{lead}{messages.length>1?' · '+(messages.length-1)+' more':''}</summary>{messages.filter(message=>message!==lead).map(message=><p key={message}>{message}</p>)}</details>}
  </div>;
}
