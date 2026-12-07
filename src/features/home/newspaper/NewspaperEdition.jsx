import React,{useState} from 'react';
import ArticleLink,{ArticleMeta} from '../ArticleLink.jsx';
import StoryIntelligence from '../StoryIntelligence.jsx';
import {recordArticleRead} from '../readingHistory.js';
import {presentArticle,sectionLabel,publisherExcerpt} from '../articlePresentation.js';

function EditorialPhoto({src,source,eager=false}){
  const [failed,setFailed]=useState(false);
  if(!src||failed)return null;
  return <figure className="home-paper-photo"><img src={src} alt="" decoding="async" loading={eager?'eager':'lazy'} fetchPriority={eager?'high':'auto'} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/><figcaption>Image supplied by {source||'the publisher'}</figcaption></figure>;
}
function Coverage({article}){
  if(!article.relatedCoverage?.length)return null;
  return <details className="home-paper-coverage"><summary>{article.relatedCoverage.length} related {article.relatedCoverage.length===1?'report':'reports'}</summary>
    <ul>{article.relatedCoverage.map(row=><li key={row.key}><ArticleLink article={row}/><ArticleMeta article={row}/>{publisherExcerpt(row,360)&&<p>{publisherExcerpt(row,360)}</p>}</li>)}</ul>
  </details>;
}
function Excerpt({article,depth}){
  const full=publisherExcerpt(article,1000),[expanded,setExpanded]=useState(false);
  const limit=depth==='lead'?720:depth==='brief'?220:420;
  if(!full)return <p className="home-paper-excerpt home-paper-excerpt--missing">Publisher has not supplied an article excerpt.</p>;
  const text=expanded?full:publisherExcerpt(article,limit);
  return <div className="home-paper-excerpt-block"><p className="home-paper-excerpt">{text}</p>{full.length>limit&&<button type="button" className="home-paper-expand" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Show less':'Show full publisher excerpt'}</button>}</div>;
}
function EditorialCard({article,images,depth='support'}){
  const display=presentArticle(article,images,1000);
  // Only show a photograph from this article. Related reports retain their
  // own attribution instead of lending a potentially misleading image.
  return <article className={'home-editorial-card home-paper-article home-paper-article--'+depth}>
    <div className="home-paper-kicker">{sectionLabel(article.section)}</div>
    <h3 className="image-card__headline"><ArticleLink article={display}/></h3>
    <div className="home-paper-byline"><ArticleMeta article={display}/></div>
    {depth!=='brief'&&display.imageUrl&&<EditorialPhoto key={display.imageUrl} src={display.imageUrl} source={display.source} eager={depth==='lead'}/>}
    <Excerpt article={display} depth={depth}/>
    {display.link&&<div className="home-paper-read"><a href={display.link} target="_blank" rel="noopener noreferrer" onClick={()=>recordArticleRead(article)} aria-label={'Read original report: '+display.title}>Read original report ↗</a></div>}
    <Coverage article={article}/>
    <StoryIntelligence article={article}/>
  </article>;
}
// Preserve the independent editorial engine's selection and order.
export default function NewspaperEdition({edition}){
  const [lead,...support]=edition.headlines;
  return <div className="newspaper-layout home-editorial-edition" data-home-editorial-edition>
    {lead&&<section id="paper-headlines" className="headlines-zone" aria-label="Top Stories">
      <h2 className="zone-title">Top Stories</h2>
      <div className={'headlines-grid'+(support.length?'':' headlines-grid--solo')}>
        <div className="headline-lead"><EditorialCard article={lead} depth="lead" images={edition.enableImages}/></div>
        {support.length>0&&<div className="headline-supporting">{support.map(article=><EditorialCard key={article.key} article={article} images={edition.enableImages}/>)}</div>}
      </div>
    </section>}
    {edition.leads.length>0&&<section id="paper-leads" className="leads-zone" aria-label="More From Today"><h2 className="zone-title">More From Today</h2><div className="leads-scroll">{edition.leads.map(article=><EditorialCard key={article.key} article={article} images={edition.enableImages}/>)}</div></section>}
    {edition.briefs.length>0&&<section id="paper-briefs" className="briefs-zone" aria-label="News Briefs"><h2 className="zone-title">News Briefs</h2><div className="briefs-list">{edition.briefs.map(article=><EditorialCard key={article.key} article={article} depth="brief" images={false}/>)}</div></section>}
  </div>;
}
