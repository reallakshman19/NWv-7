import React from 'react';
import {canonicalNewsUrl} from '../../services/newsStoryIdentity.js';
import {sanitizeHtmlText} from '../../utils/htmlText.js';
import {recordArticleRead} from './readingHistory.js';
export default function ArticleLink({ article }) {
  const link=canonicalNewsUrl(article.link),title=sanitizeHtmlText(article.title)||'Untitled report';
  return link ? <a href={link} target="_blank" rel="noopener noreferrer" onClick={()=>recordArticleRead(article)}>{title}</a> : <span>{title}</span>;
}
export function ArticleMeta({ article }) {
  return <small>{[sanitizeHtmlText(article.source), sanitizeHtmlText(article.section), article.publishedAt ? new Date(article.publishedAt).toLocaleString() : 'Publication time unknown'].filter(Boolean).join(' · ')}</small>;
}
