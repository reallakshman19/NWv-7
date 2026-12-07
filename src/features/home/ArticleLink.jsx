import React from 'react';
export default function ArticleLink({ article }) {
  return article.link ? <a href={article.link} target="_blank" rel="noopener noreferrer">{article.title}</a> : <span>{article.title}</span>;
}
export function ArticleMeta({ article }) {
  return <small>{[article.source, article.section, article.publishedAt ? new Date(article.publishedAt).toLocaleString() : 'Publication time unknown'].filter(Boolean).join(' · ')}</small>;
}
