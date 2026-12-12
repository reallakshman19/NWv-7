import React,{useMemo} from 'react';
import {editorialStoryAngles} from '../../services/insightOverviewIntelligence.js';
import {ReportLink,Publication} from './InsightEditorialOverview.jsx';
import InsightAngleLabel from './InsightAngleLabel.jsx';
import InsightQualification from './InsightQualification.jsx';

export default function InsightStoryAngles({event}){
 const groups=useMemo(()=>event.rankedAngleEvidence?event.rankedAngleEvidence.map(({row,evidence},index)=>({key:'ranked-'+index,evidence,relation:row.occurrenceAnchorId===event.lead?.occurrenceAnchorId?'same-occurrence':'related-coverage',rows:(event.rankedAngleEvidence[index].contributions||[{row,evidence}]).flatMap(contribution=>[contribution,...(contribution.observations||[])])})):editorialStoryAngles(event),[event]);
 if(!groups.length)return null;
 return <section aria-label="Reporting angles">
  <h3>Reporting angles</h3>
  {groups.map(group=><details className="ib-perspective" key={group.key}>
   <summary><InsightAngleLabel evidence={group.evidence} passive/> <span className="ib-meta">· {new Set(group.rows.map(item=>item.row.url)).size} reports</span></summary>
   {group.rows.some(({row})=>row.occurrenceAnchorId!==event.lead?.occurrenceAnchorId)&&<InsightQualification kind="related">Related coverage; shared occurrence is not established.</InsightQualification>}
   {group.rows.map(({row,evidence})=><div className="ib-support" key={row.id+'-'+evidence.scope}><ReportLink row={row}/>{(event.rankedAngleEvidence||evidence.sourceContext)&&evidence.scope&&<p>{evidence.scope}</p>}<div className="ib-meta">{row.publisher} · <Publication row={row}/>{row.indexedHistorical&&<span> · Earlier observed source</span>}</div></div>)}
  </details>)}
 </section>;
}
