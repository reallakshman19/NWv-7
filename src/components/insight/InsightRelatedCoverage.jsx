import React from 'react';

export default function InsightRelatedCoverage({matches,stories,onOpen}){
 if(!matches?.length)return null;
 const byId=new Map(stories.map(story=>[story.id,story]));
 return <details className="ib-coverage-note ib-related-coverage">
  <summary>Related coverage ({matches.length})</summary>
  <p className="ib-meta">These ranked briefings share reports with this one. They may cover different incidents. The ranked list stays unchanged.</p>
  <ul>
   {matches.map(match=>{
    const story=byId.get(match.storyId);
    return story?<li key={match.storyId}>
     <button type="button" className="ib-related-open" onClick={()=>onOpen(story)}>
      <strong>#{match.position} · {story.rankedTitle||story.title}</strong>
      <span className="ib-meta">{match.sharedReportCount} shared source reports</span>
     </button>
    </li>:null;
   })}
  </ul>
 </details>;
}
