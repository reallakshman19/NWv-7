import React from 'react';
import { Link } from 'react-router-dom';
import Header from '../../../components/Header.jsx';
import BreakingNews from '../../../components/BreakingNews.jsx';
import DailyDigestSection from '../../../components/DailyDigestSection.jsx';
import SectionsDataSourceToggle from '../../../components/SectionsDataSourceToggle.jsx';
import HomeCityNews from '../HomeCityNews.jsx';
import TravelLocationBanner from '../../../components/travel/TravelLocationBanner.jsx';
import HomeNavigation from '../HomeNavigation.jsx';
import { useHomeWidgets } from '../useHomeWidgets.js';
import { usePullToRefresh } from '../../../hooks/usePullToRefresh.js';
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
  const { edition, loading, warnings, refresh, at, rows, processing, processingWarning, archive } = useNewspaperHomeViewModel();
  const widgets=useHomeWidgets(rows,refresh);
  const {themeToggleProps}=widgets;
  const marketTickerProps=null; // Existing widget owns its MarketContext lifecycle.
  const {pullDistance,refreshing}=usePullToRefresh(widgets.refresh);
  return <div className="page-container mode-newspaper-home">
    <Header title="Newspaper" showMarket marketTickerProps={marketTickerProps} themeToggleProps={themeToggleProps} actions={<div className="header__actions"><button type="button" onClick={widgets.refresh}>Refresh</button><Link to="/refresh" aria-label="Refresh options">↻</Link><Link to="/settings" aria-label="Settings">⚙</Link></div>} />
    <SectionsDataSourceToggle />
    <main className="main-content home-newspaper">
      <div role="status" style={{height:refreshing?36:pullDistance,overflow:'hidden'}}>{refreshing?'Refreshing…':'Pull to refresh'}</div>
      <BreakingNews items={widgets.breaking}/>
      <QuickWeather />
      <TravelLocationBanner profile={widgets.travel.profile}/>
      <HomeCityNews rows={widgets.travel.localRows} city={widgets.activeCity}/>
      {widgets.travel.profile?.prioritizeStories&&widgets.travel.profile.key!==String(widgets.activeCity||'').toLowerCase()&&<HomeCityNews rows={widgets.travel.localRows} city={widgets.travel.profile.key}/>}
      <DailyDigestSection {...widgets.digest} onRefresh={widgets.digest.refresh}/>
      <div role="status">{loading ? 'Updating edition…' : at ? 'Last received ' + new Date(at).toLocaleTimeString() : 'No articles received yet.'}</div>
      {processing && <p role="status">Composing current edition…</p>}
      {processingWarning && <p role="status">{processingWarning}</p>}
      <div className="home-paper-edition-controls"><label>Edition <select value={archive.selected} onChange={e=>archive.setSelected(e.target.value)}><option value="live">Current edition</option>{archive.entries.map(entry=><option key={entry.day} value={entry.day}>{entry.day} · saved {new Date(entry.savedAt).toLocaleTimeString()}</option>)}</select></label> <button type="button" onClick={archive.save}>Save current edition</button></div>
      {archive.warning&&<p role="status">{archive.warning}</p>}
      {warnings.map(message => <p key={message} role="status">{message}</p>)}
      <p className="home-paper-edition-meta">{edition.distinctCoverageCount} distinct stories from {edition.candidateCount} available reports</p>
      <HomeNavigation sections={[{id:'paper-headlines',label:'Headlines',count:edition.headlines.length},{id:'paper-leads',label:'Supporting stories',count:edition.leads.length},{id:'paper-briefs',label:'Briefs',count:edition.briefs.length}].filter(x=>x.count)}/>
      {[[ 'Headlines', edition.headlines, 'headlines'], ['Supporting stories', edition.leads, 'leads'], ['Briefs', edition.briefs, 'briefs']].map(([title, rows, zone]) => rows.length ? <section id={'paper-'+zone} key={zone}><h2>{title}</h2><div className={'home-paper-' + zone}>{rows.map(article => <Story key={article.key} article={article} images={zone !== 'briefs' && edition.enableImages}/>)}</div></section> : null)}
      {!edition.headlines.length && !loading && !processing && <p>No articles available for the edition. Refresh to retry.</p>}
    </main>
  </div>;
}
