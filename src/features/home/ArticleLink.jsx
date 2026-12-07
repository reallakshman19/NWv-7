import React from 'react';
import {addReadArticle} from '../../utils/storage.js';
export default function ArticleLink({ article }) {
  return article.link ? <a href={article.link} target="_blank" rel="noopener noreferrer" onClick={()=>{try{addReadArticle(article);}catch{/* reading never depends on history storage */}}}>{article.title}</a> : <span>{article.title}</span>;
}
export function ArticleMeta({ article }) {
  return <small>{[article.source, article.section, article.publishedAt ? new Date(article.publishedAt).toLocaleString() : 'Publication time unknown'].filter(Boolean).join(' · ')}</small>;
}
