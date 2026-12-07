import React from 'react';
export default function HomeReadingStatus({loading,processing,at,warnings=[],processingWarning,extraWarning,label}){
  const messages=[...new Set([...warnings,processingWarning,extraWarning].filter(Boolean))];
  return <div className="home-reading-status"><span role="status">{loading?'Updating '+label+'…':processing?'Organizing '+label+'…':at?'Updated '+new Date(at).toLocaleTimeString():'Waiting for reports'}</span>
    {messages.length>0&&<details><summary>{processingWarning||messages[0]}{messages.length>1?' · '+(messages.length-1)+' more':''}</summary>{messages.filter(message=>message!==(processingWarning||messages[0])).map(message=><p key={message}>{message}</p>)}</details>}
  </div>;
}
