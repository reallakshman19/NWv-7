import React from 'react';
import {ImageCard} from '../../../components/ImageCard.jsx';
import ArticleLink,{ArticleMeta} from '../ArticleLink.jsx';
import {recordArticleRead} from '../readingHistory.js';
import StoryIntelligence from '../StoryIntelligence.jsx';
import {presentArticle,sectionLabel} from '../articlePresentation.js';
function RelatedCoverage({article}){
  if(!article.relatedCoverage?.length)return null;
  return <details className="home-paper-coverage"><summary>{article.relatedCoverage.length} related reports</summary><ul>{article.relatedCoverage.map(row=><li key={row.key}><ArticleLink article={row}/><ArticleMeta article={row}/></li>)}</ul></details>;
}
function EditorialCard({article,images,size}){
  const display=presentArticle(article,images);
  return <div className="home-editorial-card">
    <ImageCard key={display.key+'|'+display.imageUrl} article={display} size={size} href={display.link||undefined} badge={sectionLabel(article.section)} showSource onClick={display.link?()=>recordArticleRead(article):undefined}/>
    <RelatedCoverage article={article}/>
    <StoryIntelligence article={article}/>
  </div>;
}
function Brief({article}){
  return <article className="brief-item"><h3 className="brief-title"><ArticleLink article={article}/></h3><div className="brief-meta"><ArticleMeta article={article}/></div><RelatedCoverage article={article}/></article>;
}
// Deliberately presentation-only. The independent editorial engine has
// already selected all three disjoint zones; no image-first reranking here.
export default function NewspaperEdition({edition}){
  const [lead,...support]=edition.headlines;
  return <div className="newspaper-layout home-editorial-edition" data-home-editorial-edition>
    {lead&&<section id="paper-headlines" className="headlines-zone" aria-label="Top Stories">
      <h2 className="zone-title">Top Stories</h2>
      <div className={'headlines-grid'+(support.length?'':' headlines-grid--solo')}>
        <div className="headline-lead"><EditorialCard article={lead} size="large" images={edition.enableImages}/></div>
        {support.length>0&&<div className="headline-supporting">{support.map(article=><EditorialCard key={article.key} article={article} size="medium" images={edition.enableImages}/>)}</div>}
      </div>
    </section>}
    {edition.leads.length>0&&<section id="paper-leads" className="leads-zone" aria-label="More From Today"><h2 className="zone-title">More From Today</h2><div className="leads-scroll">{edition.leads.map(article=><EditorialCard key={article.key} article={article} size="medium" images={edition.enableImages}/>)}</div></section>}
    {edition.briefs.length>0&&<section id="paper-briefs" className="briefs-zone" aria-label="News Briefs"><h2 className="zone-title">News Briefs</h2><div className="briefs-list">{edition.briefs.map(article=><Brief key={article.key} article={article}/>)}</div></section>}
  </div>;
}
