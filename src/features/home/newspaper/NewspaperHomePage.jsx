import React from 'react';
import {Link} from 'react-router-dom';
import Header from '../../../components/Header.jsx';
import BreakingNews from '../../../components/BreakingNews.jsx';
import {NewspaperMasthead} from '../../../components/NewspaperMasthead.jsx';
import SectionsDataSourceToggle from '../../../components/SectionsDataSourceToggle.jsx';
import HomeNavigation from '../HomeNavigation.jsx';
import HomeUtilityRail from '../HomeUtilityRail.jsx';
import HomeReadingStatus from '../HomeReadingStatus.jsx';
import {useHomeWidgets} from '../useHomeWidgets.js';
import {usePullToRefresh} from '../../../hooks/usePullToRefresh.js';
import {useNewspaperHomeViewModel} from './useNewspaperHomeViewModel.js';
import NewspaperEdition from './NewspaperEdition.jsx';
import './newspaper.css';
export default function NewspaperHomePage(){
  const {edition,loading,warnings,refresh,at,rows,processing,processingWarning,archive}=useNewspaperHomeViewModel();
  const widgets=useHomeWidgets(rows,refresh);
  const {themeToggleProps}=widgets;
  const marketTickerProps=null;
  const {pullDistance,refreshing}=usePullToRefresh(widgets.refresh);
  const saved=archive.entries.find(entry=>entry.day===archive.selected);
  const sections=[{id:'paper-headlines',label:'Top Stories',count:edition.headlines.length},{id:'paper-leads',label:'More From Today',count:edition.leads.length},{id:'paper-briefs',label:'News Briefs',count:edition.briefs.length}].filter(x=>x.count);
  return <div className="page-container mode-newspaper-home">
    <Header title="Newspaper" showMarket marketTickerProps={marketTickerProps} themeToggleProps={themeToggleProps} actions={<div className="header__actions"><button type="button" className="header__action-btn" aria-label="Refresh Newspaper" onClick={widgets.refresh}>↻</button><Link to="/refresh" className="header__action-btn" aria-label="Refresh options">⏱</Link><Link to="/settings" className="header__action-btn" aria-label="Settings">⚙</Link></div>}/>
    <SectionsDataSourceToggle/>
    <main className="main-content home-newspaper">
      <div role="status" style={{height:refreshing?36:pullDistance,overflow:'hidden'}}>{refreshing?'Refreshing…':'Pull to refresh'}</div>
      <NewspaperMasthead headingLevel="h2" editionDate={saved?.savedAt} editionLabel={saved?saved.day.split(' · ')[1]||'Saved edition':undefined}/>
      <BreakingNews items={widgets.breaking}/>
      <div className="home-reading-toolbar home-paper-edition-controls">
        <label>Edition <select aria-label="Select newspaper edition" value={archive.selected} onChange={e=>archive.setSelected(e.target.value)}><option value="live">Current edition</option>{archive.entries.map(entry=><option key={entry.day} value={entry.day}>{entry.day} · {new Date(entry.savedAt).toLocaleTimeString()}</option>)}</select></label>
        <button type="button" onClick={archive.save}>Save current edition</button>
        <span>{edition.distinctCoverageCount} stories · {edition.candidateCount} reports{saved?' · archived':''}</span>
      </div>
      <HomeReadingStatus loading={loading} processing={processing} at={at} warnings={warnings} processingWarning={processingWarning} extraWarning={archive.warning} label="edition"/>
      <div className="home-reading-grid">
        <div className="home-reading-primary">
          <HomeNavigation sections={sections}/>
          <NewspaperEdition edition={edition}/>
          {!sections.length&&!loading&&!processing&&<p role="status">No articles available for the edition. Refresh to retry.</p>}
        </div>
        <HomeUtilityRail widgets={widgets}/>
      </div>
    </main>
  </div>;
}
