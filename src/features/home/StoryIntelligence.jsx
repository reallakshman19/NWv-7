import React,{useState} from 'react';
import {buildStoryInfoText} from '../../utils/storyMeta.js';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
import StoryCritique from '../../components/StoryCritique.jsx';
// Review and ranking details are optional; neither delays publisher links.
export default function StoryIntelligence({article, coverage, showCritique=false}){
  const [open,setOpen]=useState(false);
  const ranking = article._topStoryRank || article._scoreBreakdown;
  if (!ranking && !showCritique) return null;
  return <details className="home-story-intelligence" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{showCritique ? 'Critique & sources' : 'Story intelligence'}</summary>
    {open && <>
      {showCritique && <StoryCritique story={coverage?.length ? {...article, newsEvidenceRows: coverage} : article} />}
      {ranking && <pre>{buildStoryInfoText(article,{includeScoreBreakdown:true}).split('\n').map(line=>sanitizeHtmlText(line)).join('\n')}</pre>}
    </>}
  </details>;
}
