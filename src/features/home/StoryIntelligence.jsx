import React,{useId,useMemo,useState} from 'react';
import {buildStoryInfoText} from '../../utils/storyMeta.js';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
import StoryCritique from '../../components/StoryCritique.jsx';
import StoryEvidenceActions from '../../components/StoryEvidenceActions.jsx';
// Review and ranking details are optional; neither delays publisher links.
export default function StoryIntelligence({article, coverage, showCritique=false}){
  const [open,setOpen]=useState(false);
  const [selection,setSelection]=useState(null);
  const panelId=useId();
  const story=useMemo(()=>coverage?.length ? {...article, newsEvidenceRows: coverage} : article,[article,coverage]);
  const panel=selection?.story===story ? selection.panel : null;
  const ranking = article._topStoryRank || article._scoreBreakdown;
  if (!ranking && !showCritique) return null;
  return <>
    {showCritique && <>
      <StoryEvidenceActions story={story} panel={panel} panelId={panelId}
        onOpen={(_, next) => setSelection(panel === next ? null : { story, panel: next })} />
      <div id={panelId} className="story-evidence-inline" hidden={!panel}>
        {panel && <StoryCritique story={story} panel={panel} />}
      </div>
    </>}
    {ranking && <details className="home-story-intelligence" onToggle={event=>setOpen(event.currentTarget.open)}>
      <summary>Story intelligence</summary>
      {open && <pre>{buildStoryInfoText(article,{includeScoreBreakdown:true}).split('\n').map(line=>sanitizeHtmlText(line)).join('\n')}</pre>}
    </details>}
  </>;
}
