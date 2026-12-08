import React,{useState} from 'react';
import {buildStoryInfoText} from '../../utils/storyMeta.js';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
import StoryCritique from '../../components/StoryCritique.jsx';
// Review and ranking details are optional; neither delays publisher links.
export default function StoryIntelligence({article, coverage, showCritique=false}){
  const [open,setOpen]=useState(false);
  const ranking = article._topStoryRank || article._scoreBreakdown;
  if (!ranking && !showCritique) return null;
  const story = coverage?.length ? {...article, newsEvidenceRows: coverage} : article;
  return <>
    {showCritique && <div className="story-evidence-controls">
      <EvidenceDisclosure story={story} panel="sources" label="Sources" />
      <EvidenceDisclosure story={story} panel="views" label="Other views" />
    </div>}
    {ranking && <details className="home-story-intelligence" onToggle={event=>setOpen(event.currentTarget.open)}>
      <summary>Story intelligence</summary>
      {open && <pre>{buildStoryInfoText(article,{includeScoreBreakdown:true}).split('\n').map(line=>sanitizeHtmlText(line)).join('\n')}</pre>}
    </details>}
  </>;
}

function EvidenceDisclosure({story, panel, label}) {
  const [open, setOpen] = useState(false);
  return <details className="home-story-intelligence" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{label}</summary>
    {open && <StoryCritique story={story} panel={panel} />}
  </details>;
}
