import React from 'react';
import { Link } from 'react-router-dom';
import TimelineHeader from '../../../components/TimelineHeader.jsx';
import QuickWeather from '../../../components/QuickWeather.jsx';
import ArticleLink, { ArticleMeta } from '../ArticleLink.jsx';
import { useTimelineViewModel } from './useTimelineViewModel.js';
import './timeline.css';

export default function TimelinePage() {
  const { articles, loading, warnings, refresh, at } = useTimelineViewModel();
  return <div className="page-container mode-timeline">
    <TimelineHeader title="Timeline" actions={<div className="header__actions"><button type="button" onClick={() => refresh()}>Refresh</button><Link to="/settings" aria-label="Settings">⚙</Link></div>} />
    <main className="main-content home-timeline">
      <QuickWeather />
      <div role="status">{loading ? 'Updating timeline…' : at ? 'Last received ' + new Date(at).toLocaleTimeString() : 'No articles received yet.'}</div>
      {warnings.map(message => <p key={message} role="status">{message}</p>)}
      <ol className="home-timeline-list">{articles.map(article => <li key={article.key}><ArticleMeta article={article}/><h2><ArticleLink article={article}/></h2></li>)}</ol>
      {!articles.length && !loading && <p>No articles in this time window. Adjust Timeline hours in Settings or refresh.</p>}
    </main>
  </div>;
}
