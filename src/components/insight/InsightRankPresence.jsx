import React from 'react';
export default function InsightRankPresence({history}){
 if(!history?.days?.length)return null;
 const title=history.days.map(d=>d.dayOffset===0?'Today: '+(d.rank??'unknown'):'Day −'+d.dayOffset+': '+(d.state==='ranked'?'rank '+d.rank:d.state==='unknown'?'edition unavailable':'no witnessed match')).map((label,i)=>history.days[i].semanticMatch?label+' (source-linked story)':label).map((label,i)=>history.days[i].provenance==='snapshot-reference'?label+' (snapshot reference)':label).join('; ');
 return <span className="ib-meta" data-insight-rank-days={history.daysRanked} title={title} aria-label={title}>{history.daysRanked}/{history.days.length} days ranked · {history.availableDays}/{history.days.length} editions available{history.referenceDays>0?' · '+history.referenceDays+' reference':''}</span>;
}
