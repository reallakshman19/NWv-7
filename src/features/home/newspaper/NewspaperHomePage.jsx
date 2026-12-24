import React from 'react';
import {useSettings} from '../../../context/SettingsContext.jsx';
import HomeHeaderActions,{HomeDataActions} from '../HomeHeaderActions.jsx';
import HomeUtilityJump from '../HomeUtilityJump.jsx';
import Header from '../../../components/Header.jsx';
import BreakingNews from '../../../components/BreakingNews.jsx';
import {NewspaperMasthead} from '../../../components/NewspaperMasthead.jsx';
import SectionsDataSourceToggle from '../../../components/SectionsDataSourceToggle.jsx';
import HomeNavigation from '../HomeNavigation.jsx';
import HomeUtilityRail from '../HomeUtilityRail.jsx';
import HomeReadingStatus from '../HomeReadingStatus.jsx';
import {useHomeWidgets} from '../useHomeWidgets.js';
import {useProductionReadiness} from '../../../hooks/useProductionReadiness.js';
import {usePullToRefresh} from '../../../hooks/usePullToRefresh.js';
import {useNewspaperHomeViewModel} from './useNewspaperHomeViewModel.js';
import NewspaperEdition from './NewspaperEdition.jsx';
import './newspaper.css';
import SectionsReadingFallback from '../SectionsReadingFallback.jsx';
export default function NewspaperHomePage({active=true,executionPolicy='on-demand'}={}){
  const model=useNewspaperHomeViewModel({foreground:active,executionPolicy});
  return active?<NewspaperReadingPage model={model}/>:null;
}
function NewspaperReadingPage({model}){
  const {edition,loading,warnings,refresh,at,rows,processing,processingWarning,archive,delivery,showingPreview,olderSince,editorialRanking}=model;
  useProductionReadiness('newspaper-content',Boolean((loading||processing)&&!edition.distinctCoverageCount));
  const {settings,updateSettings}=useSettings();
  const widgets=useHomeWidgets(rows,refresh);
  const {themeToggleProps}=widgets;
  const marketTickerProps=null;
  const {pullDistance,refreshing}=usePullToRefresh(widgets.refresh);
  const saved=archive.entries.find(entry=>entry.day===archive.selected);
  const sections=[{id:'paper-headlines',label:'Top Stories',count:edition.headlines.length},{id:'paper-leads',label:'More From Today',count:edition.leads.length},{id:'paper-briefs',label:'News Briefs',count:edition.briefs.length}].filter(x=>x.count);
  return <div className="page-container mode-newspaper-home">
    <Header title="Newspaper" showMarket marketTickerProps={marketTickerProps} themeToggleProps={themeToggleProps} dataActions={<HomeDataActions refresh={widgets.refresh} label="Newspaper"/>} actions={<HomeHeaderActions/>}/>
    <SectionsDataSourceToggle/>
    <main className="main-content home-newspaper">
      <div role="status" style={{height:refreshing?36:pullDistance,overflow:'hidden'}}>{refreshing?'Refreshing…':'Pull to refresh'}</div>
      <NewspaperMasthead headingLevel="h2" editionDate={saved?.savedAt} editionLabel={saved?(saved.day.includes(' · ')?saved.day.split(' · ')[1]+' edition':'Saved edition'):'Current edition'}/>
      <BreakingNews items={widgets.breaking}/>
      <div className="home-reading-toolbar home-paper-edition-controls">
        <label>Edition <select aria-label="Select newspaper edition" value={archive.selected} onChange={e=>archive.setSelected(e.target.value)}><option value="live">Current edition</option>{archive.entries.map(entry=><option key={entry.day} value={entry.day}>{entry.day} · {new Date(entry.savedAt).toLocaleTimeString()}</option>)}</select></label>
        <label>Story order <select aria-label="Edition story order" value={editorialRanking} onChange={e=>updateSettings({...settings,newspaper:{...settings.newspaper,editorialRanking:e.target.value}})}><option value="publisher">Publisher scores</option><option value="classic">Classic ranking</option><option value="chronological">Latest first</option></select></label>
        <button type="button" onClick={archive.save}>{saved?'Save current edition':'Save edition'}</button>
        <HomeUtilityJump/>
        <span className="home-edition-count">{edition.distinctCoverageCount} stories · {edition.candidateCount} reports{saved?' · archived':''}{edition.editorialRanking==='classic'?' · Classic ranking':edition.editorialRanking==='chronological'?' · Latest first':''}{edition.partial?' · partial':''}</span>
      </div>
      <HomeReadingStatus loading={loading} processing={processing} at={at} warnings={warnings} processingWarning={processingWarning} delivery={delivery} showingPreview={showingPreview} olderSince={olderSince} visibleCount={saved?0:edition.distinctCoverageCount} extraWarning={archive.warning} label="edition"/>
      <div className="home-reading-grid">
        <div className="home-reading-primary">
          <HomeNavigation sections={sections}/>
          <NewspaperEdition edition={edition}/>
          <SectionsReadingFallback layout="newspaper" top={!sections.length && !saved} world={!sections.length && !saved} loading={loading || processing} retry={widgets.refresh}/>
          {!sections.length&&!loading&&!processing&&<div className="home-retry"><p role="status">No reports are available from the selected providers. Check the data notice or retry.</p><button type="button" onClick={()=>refresh(true)}>Retry Newspaper</button></div>}
        </div>
        <HomeUtilityRail widgets={widgets}/>
      </div>
    </main>
  </div>;
}
