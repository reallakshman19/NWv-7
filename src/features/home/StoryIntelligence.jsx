import React,{useState} from 'react';
import {buildStoryInfoText} from '../../utils/storyMeta.js';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
// Optional published ranking metadata only; never run Classic's ranking engine.
export default function StoryIntelligence({article}){
  const [open,setOpen]=useState(false);
  if(!article._topStoryRank&&!article._scoreBreakdown)return null;
  return <details className="home-story-intelligence" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Story intelligence</summary>
    {open&&<pre>{buildStoryInfoText(article,{includeScoreBreakdown:true}).split('\n').map(line=>sanitizeHtmlText(line)).join('\n')}</pre>}
  </details>;
}
