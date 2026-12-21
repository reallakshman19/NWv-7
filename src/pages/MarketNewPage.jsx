import React,{lazy,Suspense,useEffect,useMemo,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {FiChevronDown} from 'react-icons/fi';
import {useNews} from '../context/NewsContext.jsx';
import {useMarketPageViewModel} from '../viewModels/useMarketPageViewModel.js';
import {CurrencyDashboardPage,FundDashboardPage,IndexDashboardPage,MarketQuoteDashboard,NewsDashboardPage} from '../market/features/overview/MarketDashboardBoards.jsx';
import {MarketNewDesk} from '../market/features/overview/MarketNewDesk.jsx';
import MarketNewWorkbench from '../market/features/overview/MarketNewWorkbench.jsx';
import {HostedMarketActivity} from '../market/features/overview/HostedMarketActivity.jsx';
import {MarketReferenceDesk} from '../market/features/overview/MarketReferenceDesk.jsx';
import {NseDashboardFeed,NseRefreshControl} from '../market/features/overview/NseDashboardFeed.jsx';
import {useNseDashboardFeed} from '../market/features/overview/useNseDashboardFeed.js';
import {useWatchlist} from '../market/features/equity/watchlistStore.js';
import {fromCanonicalKey} from '../market/features/equity/equityModel.js';
import {OfficialIndexClosePanel} from '../market/features/indices/OfficialIndexClosePanel.jsx';
import {useOfficialIndexClose} from '../market/features/indices/useOfficialIndexClose.js';
import DashboardReports from '../market/features/eod/DashboardReports.jsx';
import {loadLocalIndexSnapshot} from '../market/features/indices/localIndexSnapshot.js';
import {EconomyNews} from '../market/features/overview/EconomyNews.jsx';
import {extractFinanceBriefing} from '../market/features/events/newsReuseClient.js';
import {MARKET_FREE_OPEN_ONLY} from '../services/marketFreeOpenPolicy.js';
import {getMarketSessionState} from '../utils/marketSession.js';
import {useLiveFeedsPreference} from '../market/services/liveFeedsPreference.js';
import {lookupNseDashboardFromBrowser,nseDashboardTransport} from '../market/services/nseDashboardClient.js';
import {useHostedMarketRefresh} from '../market/services/useHostedMarketRefresh.js';
import {safeGetJson,safeSetJson} from '../data/safeStorage.js';
import './MarketNewPage.css';

const IndexWorkspace=lazy(()=>import('./MarketPage.jsx').then(module=>({default:module.IndexWorkspace})));
const TABS=[
  ['overview','Dashboard'],['indices','Indices'],['equity','Equity'],['portfolio','Portfolio'],
  ['currency-macro','Currency'],['funds','Mutual funds'],['ipo-events','News & IPO'],['reports','Reports'],
];
const TOOLS=[['catalog','Instrument catalogue'],['health','Data health'],['lab','Investment lab']];
const VIEWS=new Set([...TABS,...TOOLS].map(([view])=>view));
const WORKBENCH_VIEWS=new Set(['equity','portfolio',...TOOLS.map(([view])=>view)]);
const MARKET_DISPLAY_PREFERENCE='newsapp.market-new.auto-display.v1';
const SUBVIEWS={
  indices:['Index quotes','Global & sectors'],
  'currency-macro':['Rates','Macro & metals'],
  funds:['NAV dashboard','Fund research'],
  'ipo-events':['News','IPO & events'],
};
function marketParams(view,{key,mode}={}){
  const next=new URLSearchParams({view});
  const selected=key||(view==='ipo-events'&&mode!=='workbench'?'news':null);
  if(selected)next.set('key',selected);
  if(mode==='workbench'&&Object.hasOwn(SUBVIEWS,view))next.set('mode',mode);
  return next;
}
const link=(view,options)=>`#/market-new?${marketParams(view,options)}`;

function NewsView({detailKey}){
  const envelope=useNews()?.envelope;
  const headlines=useMemo(()=>envelope?extractFinanceBriefing(envelope).stories:[],[envelope]);
  return <EconomyNews render={({releases})=><NewsDashboardPage detailKey={detailKey??'news'} releases={releases} headlines={headlines}/>}/>;
}

export default function MarketNewPage(){
  const [params,setParams]=useSearchParams();
  const requested=params.get('view');
  const view=VIEWS.has(requested)?requested:'overview';
  const key=params.get('key')||(view==='currency-macro'?params.get('pair'):null);
  const isWorkbench=params.get('mode')==='workbench'&&Object.hasOwn(SUBVIEWS,view);
  const showQuoteBoard=view==='overview'||view==='indices'&&!isWorkbench;
  const {marketData,marketSettings,loading,refreshMarket}=useMarketPageViewModel();
  const [notice,setNotice]=useState('');
  const [quoteError,setQuoteError]=useState('');
  const [refreshing,setRefreshing]=useState(false);
  const [localQuotes,setLocalQuotes]=useState(null);
  const [clock,setClock]=useState(Date.now);
  const {liveFeedsEnabled}=useLiveFeedsPreference();
  const [marketDataPreference,setMarketDataPreference]=useState(()=>{
    const saved=safeGetJson(MARKET_DISPLAY_PREFERENCE,null);
    return typeof saved==='boolean'?saved:null;
  });
  const showHostedMarket=marketDataPreference??liveFeedsEnabled;
  const tradingHolidays=marketSettings?.tradingHolidays;
  const sessionState=getMarketSessionState({now:new Date(clock),tradingHolidays});
  const transport=nseDashboardTransport();
  const needsIndexFeed=showQuoteBoard&&(!key||!key.toUpperCase().startsWith('INDEX:BSE:'));
  const {keys:watchlist}=useWatchlist();
  const watchlistSymbols=watchlist.map(fromCanonicalKey).filter(Boolean);
  const nseFeed=useNseDashboardFeed(lookupNseDashboardFromBrowser);
  const nseActions=<NseRefreshControl transport={transport} feed={nseFeed} onRefresh={()=>nseFeed.refresh(watchlistSymbols)}/>;
  const sourceDay=nseFeed.rows.reduce((latest,row)=>row.date>latest?row.date:latest,'');
  const officialClose=useOfficialIndexClose(clock,sourceDay);
  const closingReport=!sessionState.withinContinuousHours?officialClose.report:null;
  const closingFeed=closingReport?{...nseFeed,rows:closingReport.rows,fromClosingCsv:true}:nseFeed;
  const closePanel=view==='reports'||needsIndexFeed
    ? <OfficialIndexClosePanel state={officialClose} showRows={view==='reports'||!closingReport}/> : null;
  const hosted=useHostedMarketRefresh(showHostedMarket&&showQuoteBoard,sessionState.withinContinuousHours,tradingHolidays);
  function setMarketDisplay(enabled){
    setMarketDataPreference(enabled);
    safeSetJson(MARKET_DISPLAY_PREFERENCE,enabled);
  }
  const enableMarketDisplay=()=>setMarketDisplay(true);
  const nseFeedProps={canLookup:Boolean(transport),session:sessionState,now:clock,
    lookup:lookupNseDashboardFromBrowser,feed:closingFeed};
  useEffect(()=>{
    const previous=document.title;
    document.title='Market_NEW | NewsnWeather';
    const timer=setInterval(()=>setClock(Date.now()),15000);
    return()=>{clearInterval(timer);document.title=previous;};
  },[]);
  useEffect(()=>{
    let active=true;
    loadLocalIndexSnapshot().then(quotes=>{if(active)setLocalQuotes(quotes);}).catch(()=>{
      if(active){setLocalQuotes([]);setQuoteError('Saved index snapshots could not be read.');}
    });
    return()=>{active=false;};
  },[]);

  async function refresh(){
    if(refreshing)return;
    setRefreshing(true);setNotice('Refreshing…');
    try{
      await refreshMarket(true);setNotice('Index feed checked');
    }catch(error){setQuoteError(error.message);setNotice('');}
    finally{setRefreshing(false);}
  }

  const indexBoard={
    data:marketData,localQuotes:localQuotes??[],session:sessionState,now:clock,
    hostedEnabled:showHostedMarket,hostedRefreshKey:hosted.refreshKey,hostedAutoActive:hosted.autoActive,
    onRefresh:MARKET_FREE_OPEN_ONLY?undefined:refresh,
  };
  function navigate(nextView,options){
    if(VIEWS.has(nextView))setParams(marketParams(nextView,options));
  }

  const workbenchProps={
    view,detailKey:key,pair:key,marketData,marketSettings,loading,onNavigate:navigate,onRefresh:refresh,
  };
  const renderTab=([id,label])=><a key={id} href={link(id)} aria-current={view===id?'page':undefined}>{label}</a>;
  return <div className="market-new">
    <header className="market-new-heading">
      <h1>Market_NEW</h1>
      <details className="market-new-tools" data-current={TOOLS.some(([id])=>id===view)||undefined} onKeyDown={event=>{
        if(event.key!=='Escape'||!event.currentTarget.open)return;
        event.currentTarget.open=false;
        event.currentTarget.querySelector('summary')?.focus();
      }}>
        <summary>Tools <FiChevronDown aria-hidden="true"/></summary>
        <div className="market-new-tools-links" onClick={event=>{
          if(event.target.closest('a'))event.currentTarget.parentElement.open=false;
        }}>
          {TOOLS.map(renderTab)}
          <a href="#/markets">Market classic</a>
        </div>
      </details>
    </header>
    <nav className="market-new-nav" aria-label="Market_NEW tabs">{TABS.map(renderTab)}</nav>
    <main id="market-new-content" className="market-new-content">
      {notice&&<div role="status" className="market-board-notice">{notice}</div>}
      {quoteError&&<div role="alert" className="market-board-notice">{quoteError}</div>}
      {Object.hasOwn(SUBVIEWS,view)&&<nav className="market-board-actions market-new-subviews" aria-label={`${TABS.find(([id])=>id===view)[1]} views`}>
        <a className="market-board-button" href={link(view,{key})} aria-current={!isWorkbench?'page':undefined}>{SUBVIEWS[view][0]}</a>
        <a className="market-board-button" href={link(view,{key,mode:'workbench'})} aria-current={isWorkbench?'page':undefined}>{SUBVIEWS[view][1]}</a>
      </nav>}
      {view==='overview'&&<>
        <header className="market-overview-header">
          <div><h2>India market</h2><span className="market-board-status">{sessionState.isOpen===false?'NSE session closed':sessionState.label}</span></div>
          <div className="market-board-actions market-overview-actions">
            {nseActions}
            <a className="market-board-button" href={link('health')} aria-label="Data sources">Sources</a>
            <button type="button" className="market-board-button" aria-label={showHostedMarket?'Hide provider widgets':'Show provider widgets'}
              aria-pressed={showHostedMarket} onClick={()=>setMarketDisplay(!showHostedMarket)}>Widgets</button>
          </div>
        </header>
        <div className="market-overview-grid">
          <div className="market-overview-main">
            <NseDashboardFeed {...nseFeedProps}/>
            {closePanel}
          </div>
          <aside className="market-overview-rail" aria-label="Reference data and workbench">
            <MarketNewDesk onNavigate={navigate} stockQuotes={nseFeed.stocks}/>
            <MarketReferenceDesk onNavigate={navigate}/>
          </aside>
          <div className="market-overview-widgets">
            <MarketQuoteDashboard {...indexBoard}/>
            <HostedMarketActivity active={showHostedMarket} hostedRefreshKey={hosted.refreshKey}/>
          </div>
        </div>
      </>}
      {view==='indices'&&!isWorkbench&&<>
        {closePanel}
        <IndexDashboardPage key={key??'indices'} {...indexBoard} detailKey={key}
          indexObservations={closingFeed.rows} preferClosingCsv={Boolean(closingReport)} nseActions={nseActions}
          onEnableHosted={enableMarketDisplay} renderIndexSource={id=><NseDashboardFeed {...nseFeedProps} indexId={id}/>}/>
      </>}
      {view==='reports'&&<>{closePanel}<DashboardReports/></>}
      {view==='currency-macro'&&!isWorkbench&&<CurrencyDashboardPage key={key??'pairs'} detailKey={key}/>}
      {view==='funds'&&!isWorkbench&&<FundDashboardPage key={key??'funds'} detailKey={key}/>}
      {view==='ipo-events'&&!isWorkbench&&<NewsView detailKey={key}/>}
      {view==='indices'&&isWorkbench&&<Suspense fallback={<div role="status">Loading index research…</div>}>
        <IndexWorkspace data={marketData??{sourceMode:MARKET_FREE_OPEN_ONLY?'free-open-only':undefined}}
          settings={marketSettings} loading={loading} onRefresh={MARKET_FREE_OPEN_ONLY?null:refresh}/>
      </Suspense>}
      {(WORKBENCH_VIEWS.has(view)||isWorkbench&&view!=='indices')&&
        <MarketNewWorkbench key={`${view}:${key??''}`} {...workbenchProps}/>}
    </main>
  </div>;
}
