import React from 'react';
import InsightQualification from './InsightQualification.jsx';
export default function InsightAngleLabel({evidence,passive=false}){
 if(!evidence?.label)return null;
 return <span className="ib-angle-label" data-angle-basis={evidence.basis||'unknown'}>
  <span>{evidence.label}</span>
  {(evidence.sourceContext||evidence.basis==='role-action')&&<InsightQualification passive={passive}>{evidence.sourceContext?'Angle from the same publisher’s selected article context; not a headline assertion.':'Source wording suggests this angle; not a verified proposition.'}</InsightQualification>}
 </span>;
}
