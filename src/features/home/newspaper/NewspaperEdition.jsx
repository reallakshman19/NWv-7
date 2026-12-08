import React,{useState} from 'react';
import StoryPhoto from '../StoryPhoto.jsx';
import StoryFrame from '../StoryFrame.jsx';
import ArticleLink,{ArticleMeta} from '../ArticleLink.jsx';
import StoryIntelligence from '../StoryIntelligence.jsx';
import {recordArticleRead} from '../readingHistory.js';
import {presentArticle,sectionLabel,publisherExcerpt,splitPublisherExcerpt} from '../articlePresentation.js';

function Coverage({article}){
  const [open,setOpen]=useState(false);
  if(!article.relatedCoverage?.length)return null;
  return <details className="home-paper-coverage" onToggle={event=>setOpen(event.currentTarget.open)}><summary>{article.relatedCoverage.length} related {article.relatedCoverage.length===1?'report':'reports'}</summary>
    {open&&<ul>{article.relatedCoverage.map(row=>{
      const summary=publisherExcerpt(row,360);
      return <li key={row.key}><ArticleLink article={row}/><ArticleMeta article={row}/>{summary&&<p>{summary}</p>}</li>;
    })}</ul>}
  </details>;
}
function Excerpt({article,depth,photo}){
  const full=publisherExcerpt(article,1000),[expanded,setExpanded]=useState(false);
  const limit=depth==='lead'?720:depth==='brief'?220:420;
  if(!full)return <>{photo}<p className="home-paper-excerpt home-paper-excerpt--missing">Publisher has not supplied an article excerpt.</p></>;
  const text=expanded?full:publisherExcerpt(article,limit);
  const {intro,rest}=depth==='lead'?splitPublisherExcerpt(text):{intro:text,rest:'' };
  return <div className="home-paper-excerpt-block"><p className={'home-paper-excerpt'+(depth==='lead'?' home-paper-intro':'')}>{intro}</p>{photo}{rest&&<p className="home-paper-excerpt home-paper-body">{rest}</p>}{full.length>limit&&<button type="button" className="home-paper-expand" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Show less':'Show full publisher excerpt'}</button>}</div>;
}
function EditorialCard({article,images,depth='support',featured=false}){
  const display=presentArticle(article,images,1000);
  const photo = depth!=='brief'&&images?<StoryPhoto article={display} relatedReports={article.relatedCoverage} variant={depth==='lead'?'lead':'editorial'} eager={depth==='lead'}/>:null;
  // Related photos are restricted to confidently matched event members and attributed.
  return <article className={'home-editorial-card home-paper-article home-paper-article--'+depth}>
    <StoryFrame lead={depth==='lead'}
      meta={<><div className="home-paper-kicker">{sectionLabel(article.section)}</div><div className="home-paper-byline"><ArticleMeta article={display}/></div></>}
      headline={<h3 className="image-card__headline"><ArticleLink article={display}/></h3>}
      photo={depth==='lead'?null:photo}
    >
      <Excerpt article={display} depth={depth} photo={depth==='lead'?photo:null}/>
    </StoryFrame>
    {display.link&&<div className="home-paper-read"><a href={display.link} target="_blank" rel="noopener noreferrer" onClick={()=>recordArticleRead(article)} aria-label={'Read original report: '+display.title}>Read original report ↗</a></div>}
    <Coverage article={article}/>
    <StoryIntelligence article={article} coverage={article.relatedCoverage} showCritique={featured || article.isBreaking === true}/>
  </article>;
}
// Preserve the independent editorial engine's selection and order.
export default function NewspaperEdition({edition}){
  const [lead,...support]=edition.headlines;
  return <div className="newspaper-layout home-editorial-edition" data-home-editorial-edition>
    {lead&&<section id="paper-headlines" className="headlines-zone" aria-label="Top Stories">
      <h2 className="zone-title">Top Stories</h2>
      <div className={'headlines-grid'+(support.length?'':' headlines-grid--solo')}>
        <div className="headline-lead"><EditorialCard article={lead} featured depth="lead" images={edition.enableImages}/></div>
        {support.length>0&&<div className="headline-supporting">{support.map(article=><EditorialCard key={article.key} article={article} featured images={edition.enableImages}/>)}</div>}
      </div>
    </section>}
    {edition.leads.length>0&&<section id="paper-leads" className="leads-zone" aria-label="More From Today"><h2 className="zone-title">More From Today</h2><div className="leads-scroll">{edition.leads.map(article=><EditorialCard key={article.key} article={article} images={edition.enableImages}/>)}</div></section>}
    {edition.briefs.length>0&&<section id="paper-briefs" className="briefs-zone" aria-label="News Briefs"><h2 className="zone-title">News Briefs</h2><div className="briefs-list">{edition.briefs.map(article=><EditorialCard key={article.key} article={article} depth="brief" images={false}/>)}</div></section>}
  </div>;
}
