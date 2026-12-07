import React from 'react';
import { Link } from 'react-router-dom';
import Header from '../../../components/Header.jsx';
import QuickWeather from '../../../components/QuickWeather.jsx';
import ArticleLink, { ArticleMeta } from '../ArticleLink.jsx';
import { useNewspaperHomeViewModel } from './useNewspaperHomeViewModel.js';
import './newspaper.css';
function Story({ article, images }) {
  const [failed, setFailed] = React.useState(false);
  const image = typeof article.imageUrl === 'string' && /^https?:\/\//i.test(article.imageUrl) ? article.imageUrl : null;
  return <article>{images && image && !failed && <img src={image} alt="" loading="lazy" onError={() => setFailed(true)} />}<h2><ArticleLink article={article}/></h2><ArticleMeta article={article}/>{article.relatedCoverage?.length>0 && <details className="home-paper-coverage"><summary>{article.relatedCoverage.length} related reports</summary><ul>{article.relatedCoverage.map(row=><li key={row.key}><ArticleLink article={row}/><ArticleMeta article={row}/></li>)}</ul></details>}</article>;
}
export default function NewspaperHomePage() {
  const { edition, loading, warnings, refresh, at } = useNewspaperHomeViewModel();
  return <div className="page-container mode-newspaper-home">
    <Header title="Newspaper" actions={<div className="header__actions"><button type="button" onClick={() => refresh()}>Refresh</button><Link to="/settings" aria-label="Settings">⚙</Link></div>} />
    <main className="main-content home-newspaper">
      <QuickWeather />
      <div role="status">{loading ? 'Updating edition…' : at ? 'Last received ' + new Date(at).toLocaleTimeString() : 'No articles received yet.'}</div>
      {warnings.map(message => <p key={message} role="status">{message}</p>)}
      <p className="home-paper-edition-meta">{edition.distinctCoverageCount} distinct stories from {edition.candidateCount} available reports</p>
      {[[ 'Headlines', edition.headlines, 'headlines'], ['Supporting stories', edition.leads, 'leads'], ['Briefs', edition.briefs, 'briefs']].map(([title, rows, zone]) => rows.length ? <section key={zone}><h2>{title}</h2><div className={'home-paper-' + zone}>{rows.map(article => <Story key={article.key} article={article} images={zone !== 'briefs' && edition.enableImages}/>)}</div></section> : null)}
      {!edition.headlines.length && !loading && <p>No articles available for the edition. Refresh to retry.</p>}
    </main>
  </div>;
}
