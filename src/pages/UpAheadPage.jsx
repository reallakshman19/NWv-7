import React, { Fragment, useDeferredValue, useMemo, useState } from 'react';
import { useFirstFill } from '../hooks/useFirstFill.js';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
import Maintenance from '../components/Maintenance.jsx';
import PullIndicator from '../components/PullIndicator.jsx';
import Header, { DataStatePill } from '../components/Header';
import { ImageCard } from '../components/ImageCard';
import ProgressBar from '../components/ProgressBar';
import RetailOffersPanel, { StoreOfferCards, RetailFlyerCards, RetailOfferCards } from '../components/up-ahead/RetailOffersPanel.jsx';
import { useShowMore } from '../components/up-ahead/ShowMore.jsx';
import CardPicture from '../components/up-ahead/CardPicture.jsx';
import { UpAheadSearchBox, UpAheadSearchResults } from '../components/up-ahead/UpAheadSearch.jsx';
import { searchUpAhead, searchWords } from '../services/upAheadSearch.js';
import { loadNewAppVersion } from '../runtime/routeChunkRecovery.js';
import { useRetailOffers } from '../hooks/useRetailOffers.js';
import { selectRetailOffers } from '../services/retailOffers.js';
import LocalCoverage from '../components/up-ahead/LocalCoverage.jsx';
import UpAheadRelatedListings from '../components/up-ahead/UpAheadRelatedListings.jsx';
import {upAheadRelatedListingIndex} from '../services/upAheadRelatedListings.js';
import { sanitizeHtmlText } from '../utils/htmlText.js';
import DataStateBoundary from '../components/DataStateBoundary.jsx';
import { formatUpAheadItemDate } from '../services/upAheadProjection.js';
import {upAheadTimeMs} from '../services/upAheadLifecycle.js';
import {
  useUpAheadPageViewModel,
  __upAheadPageViewModelInternalsForTest,
} from '../viewModels/useUpAheadPageViewModel';
import { useShellRuntimeProps } from '../viewModels/useShellRuntimeProps';
import PlannableCard from '../components/planner/PlannableCard.jsx';
import PlanChoiceSheet from '../components/planner/PlanChoiceSheet.jsx';
import ActionToast from '../components/planner/ActionToast.jsx';
import { PlanActionsContext } from '../components/planner/planActions.js';
import TabFilters from '../components/up-ahead/TabFilters.jsx';
import TmdbCredit from '../components/up-ahead/TmdbCredit.jsx';
import { applyTabFilters, tabFilters } from '../services/tabFilters.js';
import { unpublishedHolidayLists } from '../services/holidayCalendar.js';
import OfferFilters,{OfferDirectory} from '../components/up-ahead/OfferFilters.jsx';
import AirlineOfferCards from '../components/up-ahead/AirlineOfferCards.jsx';
import { airlineOffers } from '../services/airlines.js';
import { ALL_OFFERS, UNPRICED_TYPES, inStoreFilters, matchesOfferFilters } from '../services/offerFilters.js';
import PlaceBar from '../components/up-ahead/PlaceBar.jsx';
import { tabPlaces } from '../services/upAheadTabPlaces.js';
import { eventOrder, orderEvents } from '../services/upAheadEventOrder.js';
import { orderAlerts } from '../services/upAheadListOrder.js';
import { isReleaseRoundup } from '../services/upAheadContentRules.js';
import HorizonSection from '../components/up-ahead/HorizonSection.jsx';
import './UpAhead.css';
import {useCivicNotices} from '../features/civic/useCivicNotices.js';
import {civicViews} from '../features/civic/civicProjection.js';
import {CivicPanel,NoticeCard} from '../features/civic/CivicPanel.jsx';
import {useHealthScope} from '../components/observability/useHealthScope.js';

const {
  formatConciseDate,
} = __upAheadPageViewModelInternalsForTest;

const EVENTS_PER_PAGE = 20;
const OFFERS_PER_PAGE = 10;
const ALERTS_PER_PAGE = 6;

function UpAheadEvidencePanel({ evidence }) {
  if (!evidence) return null;

  return (
    <section className={`ua-evidence ua-evidence--${evidence.status}`} data-upahead-evidence="coverage-quality">
      <div className="ua-evidence__header">
        <div>
          <div className="ua-evidence__eyebrow">Coverage evidence</div>
          <h2>{evidence.title}</h2>
          <p>
            Source mode {evidence.sourceModeLabel} · {evidence.locationCount} location(s) · {evidence.coveredCategories.length}/{evidence.enabledCategories.length} categories covered.
          </p>
        </div>
        <div className="ua-evidence__score">
          <span>Score</span>
          <strong>{evidence.qualityScore}</strong>
        </div>
      </div>

      <div className="ua-evidence__grid">
        <div className="ua-evidence__tile">
          <span>Source</span>
          <strong>{evidence.sourceModeLabel}</strong>
        </div>
        <div className="ua-evidence__tile">
          <span>Locations</span>
          <strong>{evidence.locationCount}</strong>
        </div>
        <div className="ua-evidence__tile">
          <span>Timeline</span>
          <strong>{evidence.timelineStats.itemCount}</strong>
        </div>
        <div className="ua-evidence__tile">
          <span>Plan</span>
          <strong>{evidence.weeklyPlanStats.itemCount}</strong>
        </div>
        <div className="ua-evidence__tile">
          <span>Alerts</span>
          <strong>{evidence.visibleAlertCount}</strong>
        </div>
        <div className="ua-evidence__tile">
          <span>Offers</span>
          <strong>{evidence.visibleOfferCount}</strong>
        </div>
      </div>

      <div className="ua-evidence__chips">
        {evidence.locations.map(location => (
          <span key={location}>{location}</span>
        ))}
        {evidence.coveredCategories.slice(0, 8).map(category => (
          <span key={category}>{category}</span>
        ))}
      </div>

      <details className="ua-evidence__details">
        <summary>Evidence notes</summary>
        <ul>
          {evidence.notes.map((note, index) => (
            <li key={`ua-evidence-note-${index}`}>{note}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function UpAheadBriefingPanel({ briefing }) {
  if (!briefing) return null;

  const primaryBuckets = briefing.buckets.filter(bucket => bucket.count > 0).slice(0, 5);

  return (
    <section className={`ua-briefing ua-briefing--${briefing.status}`} data-upahead-briefing="professional-horizon">
      <div className="ua-briefing__header">
        <div>
          <div className="ua-briefing__eyebrow">Horizon briefing</div>
          <h2>{briefing.title}</h2>
          <p>
            {briefing.locationLabel} · {briefing.next72hCount} item(s) in the next 72h · {briefing.plannerReadyCount} planner-ready item(s).
          </p>
        </div>
      </div>

      <div className="ua-briefing__stats">
        <div><span>Alerts</span><strong>{briefing.alertCount}</strong></div>
        <div><span>Today</span><strong>{briefing.todayCount}</strong></div>
        <div><span>Next 72h</span><strong>{briefing.next72hCount}</strong></div>
        <div><span>Events</span><strong>{briefing.eventCount}</strong></div>
        <div><span>Offers</span><strong>{briefing.offerCount}</strong></div>
        <div><span>Releases</span><strong>{briefing.movieCount}</strong></div>
      </div>

      {briefing.highlights.length > 0 && (
        <div className="ua-briefing__highlights">
          {briefing.highlights.map(item => (
            <article key={item.id} className="ua-briefing__highlight">
              <span>{item.type}</span>
              <strong>{item.title}</strong>
              {item.date && <em>{formatConciseDate(item.date)}</em>}
            </article>
          ))}
        </div>
      )}

      <div className="ua-briefing__buckets">
        {primaryBuckets.map(bucket => (
          <div key={bucket.key} className="ua-briefing__bucket">
            <div className="ua-briefing__bucket-head">
              <strong>{bucket.label}</strong>
              <span>{bucket.count}</span>
            </div>
            <ul>
              {bucket.items.slice(0, 3).map(item => (
                <li key={item.id}>
                  <span>{item.title}</span>
                  {item.date && <em>{formatConciseDate(item.date)}</em>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <details className="ua-briefing__details">
        <summary>Briefing notes</summary>
        <ul>
          {briefing.notes.map((note, index) => (
            <li key={`ua-briefing-note-${index}`}>{note}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function GridSection({
  items,
  colorClass,
  emptyMessage,
  isOffer = false,
  onAddToPlan,
  showRelated = false,
  pageSize = Infinity,
  runningFrom = -1,
}) {
  const related=useMemo(()=>showRelated?upAheadRelatedListingIndex(items):null,[items,showRelated]);
  const { list, shown, buttons } = useShowMore(items?.length || 0, pageSize, { cards: ':scope > :not(h2)' });
  if (!items || items.length === 0) {
    return (
      <div className="modern-card empty-state" style={{ borderStyle: 'dashed', padding: '40px' }}>
        <p style={{ color: 'var(--text-secondary)' }}>{emptyMessage}</p>
      </div>
    );
  }

  return (<>
    <div ref={list} className="dashboard-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
      {items.slice(0, shown).map((item, i) => {
        const key = item.occurrenceKey || item.id || i;
        const details = <a href={item.link} target="_blank" rel="noopener noreferrer" className="ua-source-link">Details ↗</a>;
        const body = <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div className={`ua-badge ${colorClass}`}>{formatUpAheadItemDate(item)}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {item.groupedCount > 1 && (
                <span className="ua-tab-count" title={(item.sources || []).join(', ')}>🔗 {item.groupedCount} sources</span>
              )}
              {isOffer && <span>🏷️</span>}
            </div>
          </div>
          <div className="ua-card-title">
            <h3 className="modern-card__title" style={{ marginTop: '8px' }}>{sanitizeHtmlText(item.title)}</h3>
            <CardPicture src={item.imageUrl} />
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: '8px 0', flex: 1 }}>
            {sanitizeHtmlText(item.description || 'No description available.', { maxLength: 200 })}
          </p>
          {isOffer && !item.eventStartAt && <p className="ua-source-context">End date not given. Check with the {item.retailerId ? 'store' : 'airline'}.</p>}
          {(item.source || item.alertProvenance || item.retailerId) && <p className="ua-source-context">
            {item.alertProvenance || (item.retailerId ? `${item.offerMarket === 'oman' ? 'Oman' : 'India'} retailer offer`
              : isOffer ? 'News report' : item.sourceAuthority === 'official' ? 'Official calendar' : 'Event listing')}
            {item.source && ` · ${item.source}`}
            {item.city && ` · ${item.city}`}
          </p>}
          <UpAheadRelatedListings item={item} matches={related?.get(item)} onAddToPlan={onAddToPlan} />
        </>;
        const heading = i === runningFrom && <h2 className="ua-running">Already running <span>({items.length - runningFrom})</span></h2>;
        // Unconfirmed duplicates are planned from their own listings above.
        if (item.reviewGroupStatus === 'POSSIBLE_DUPLICATE_UNCONFIRMED') {
          return <Fragment key={key}>{heading}<div className="modern-card">{body}<div className="nw-card-actions">{details}</div></div></Fragment>;
        }
        return <Fragment key={key}>{heading}<PlannableCard item={item} onAddToPlan={onAddToPlan} className="modern-card" footerStart={details}>{body}</PlannableCard></Fragment>;
      })}
    </div>
    {buttons}
  </>);
}

export function UpAheadSourceDirectory({ locations = ['Chennai', 'Muscat'], channel, data, settings }) {
  if (channel !== 'alerts') return null;
  return <LocalCoverage data={data} settings={settings} locations={locations} categories={['alerts', 'weather_alerts', 'civic']} alerts />;
}

// Some news searches repeat the headline as the summary.
const plain = text => sanitizeHtmlText(text || '').replace(/[\W_]+/g, ' ').trim().toLowerCase();
function withoutRepeat(item) {
  const title = plain(item.title);
  return title && plain(item.summary).startsWith(title) && plain(item.summary).length < title.length + 40 ? { ...item, summary: '' } : item;
}

function EntertainmentStyleGrid({
  items,
  emptyMessage,
  onAddToPlan,
  roundupsFrom = -1,
}) {
  if (!items || items.length === 0) {
    return (
      <div className="modern-card empty-state" style={{ borderStyle: 'dashed', padding: '40px' }}>
        <p style={{ color: 'var(--text-secondary)' }}>{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="masonry-grid">
      {items.map(withoutRepeat).map((item, idx) => (
        <Fragment key={item.occurrenceKey || item.id || idx}>
        {idx === roundupsFrom && <h2 className="ua-running">Round-ups <span>({items.length - roundupsFrom})</span></h2>}
        <PlannableCard item={item} onAddToPlan={onAddToPlan} className="nw-image-plan">
          <ImageCard
            article={item}
            href={item.link}
            showSource
            size="medium"
          />
          {item.groupedListings && <UpAheadRelatedListings item={item} />}
        </PlannableCard>
        </Fragment>
      ))}
    </div>
  );
}

/** The time alone for today and the day alone for an older feed, so that the line fits a phone. */
function shortCheckedTime(ms) {
  const checked = new Date(ms);
  return checked.toDateString() === new Date().toDateString()
    ? checked.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : checked.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function UpAheadPage() {
  const shellRuntimeProps = useShellRuntimeProps();
  const { isWebView } = useMediaQuery();
  const [offerMode, setOfferMode] = useState('online');
  const [retailRefreshKey, setRetailRefreshKey] = useState(0);
  const {
    data,
    envelope,
    error,
    coverageNote,
    emptyMessages,
    loading,
    isRefreshing,
    loadingPhase,
    view: savedView,
    showDiagnostics,
    pullDistance,

    isStaticHost,
    upAheadSettings,
    locationLabel,

    hasVisibleContent,
    modeStr,
    modeLabel,

    civicItems,
    combinedAlerts,
    onlineOffers,
    offlineOffers,
    movieCards,
    festivalCards,
    eventItems,
    suggestedItems,
    upAheadEvidence,
    upAheadBriefing,
    laterItems,
    beyondCounts,

    setView: openView,
    setShowDiagnostics,
    loadData,
    handleAddToPlan,
    handleRemoveFromPlan,
    updateUpAhead,
    watchlistError,
    toast,
    closeToast,
    undoToast,
    isPlanned,
    planOnDay,
  } = useUpAheadPageViewModel();
  const [menuItem, setMenuItem] = useState(null);
  // A search replaces the tab's content until it is cleared or a tab is opened.
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search);
  const view = searchWords(search).length ? 'search' : savedView;
  const setView = next => { setSearch(''); openView(next); };
  const planActions = useMemo(() => ({ isPlanned, openMenu: setMenuItem }), [isPlanned]);

  const placesFor=tab=>tabPlaces(upAheadSettings,tab);
  const offerPlaces=useMemo(()=>tabPlaces(upAheadSettings,'offers'),[upAheadSettings]);
  const offerFilters=useMemo(()=>{
    const saved={...ALL_OFFERS,...upAheadSettings?.offers};
    return offerMode==='offline'?inStoreFilters(saved):saved;
  },[upAheadSettings,offerMode]);
  const shownOffers=items=>(items||[]).filter(item=>matchesOfferFilters(item,offerFilters));
  // Each tab's saved filters: the bar, the matching rows and the empty message.
  const filterTab=(tab,...lists)=>{
    const filters=tabFilters(upAheadSettings,tab);
    const active=Object.values(filters).some(value=>value!=='all');
    const results=lists.map(items=>applyTabFilters(tab,items,filters));
    const unstated={};
    for(const row of results)for(const [what,count] of Object.entries(row.unstated))unstated[what]=(unstated[what]||0)+count;
    return {active,lists:results.map(row=>row.items),empty:message=>active?'Nothing matches these filters.':message,
      bar:<TabFilters tab={tab} filters={filters} unstated={unstated} periods={lists.length>1}
        onChange={next=>updateUpAhead({...upAheadSettings,filters:{...upAheadSettings?.filters,[tab]:next}})}/>};
  };
  const placeBar=(tab,children)=><PlaceBar key={tab||'main'} tab={tab} upAhead={upAheadSettings} onChange={updateUpAhead}>{children}</PlaceBar>;
  // Alerts and Civics may use different cities; load both and split by city.
  const civicState=useCivicNotices({locations:[...new Set([...placesFor('alerts'),...placesFor('civics')])],enabled:['feed','alerts','search'].includes(view)});
  const inPlaces=(rows,tab,field)=>{const names=placesFor(tab).map(name=>String(name).toLowerCase());return (rows||[]).filter(row=>names.includes(String(row[field]).toLowerCase()));};
  const civicsFor=tab=>civicViews(inPlaces(civicState.items,tab,'city'),civicItems,combinedAlerts,upAheadSettings?.categories)[tab];
  const civicView={alerts:civicsFor('alerts'),civics:civicsFor('civics')};
  // It arrives with the cards and stands above them, so nothing moves. Mostly about weather and civic
  // sources, so on Offers and Holidays it stands below.
  const noteOnSources = !error && coverageNote && <p className="ua-coverage-note" role="status">{coverageNote}</p>;
  const civicStateFor=tab=>({...civicState,coverage:inPlaces(civicState.coverage,tab,'name')});
  const civicActive=view==='feed'||view==='alerts';
  const releases=filterTab('releases',movieCards,laterItems?.movies);
  const events=filterTab('events',eventItems,laterItems?.events);
  const order=eventOrder(upAheadSettings);
  const alerts=filterTab('alerts',civicView.alerts);
  const orderedAlerts=orderAlerts(alerts.lists[0],civicState.now);
  // A list starts again at its first page when its places or filters change.
  const offersKey=JSON.stringify([offerMode,offerPlaces,offerFilters]);
  const holidays=filterTab('holidays',festivalCards,laterItems?.festivals);
  const civics=filterTab('civics',civicView.civics);
  useHealthScope('up-ahead',{filters:{civic:civicState.scopeIds||[]},dependencies:view==='feed'?'civic-only':null});

  const shoppingEnabled=upAheadSettings?.categories?.shopping!==false;
  const airlinesEnabled=upAheadSettings?.categories?.airlines!==false;
  // One file holds shop and airline offers.
  const retailState=useRetailOffers(retailRefreshKey,shoppingEnabled||airlinesEnabled);
  // Suggested mixes several sources in date order, so it waits for the first answer of each.
  // The holidays, which the app knows by itself, have no fetch time and would show alone first.
  const suggestionsReady = useFirstFill(!loading && !retailState.loading && Boolean(data?.fetchedAt || error));
  const retailRows=useMemo(()=>{
    if(!shoppingEnabled)return {online:[],offline:[]};
    return Object.fromEntries(['online','offline'].map(channel=>[channel,selectRetailOffers(retailState.snapshot,{locations:offerPlaces,channel,now:retailState.now})]));
  },[shoppingEnabled,retailState.snapshot,retailState.now,offerPlaces]);
  const airfareRows=useMemo(()=>airlinesEnabled?airlineOffers(offerPlaces,retailState.now,retailState.snapshot?.airlineOffers):[],[airlinesEnabled,offerPlaces,retailState.now,retailState.snapshot]);
  const shownAirfares=offerMode==='online'&&['all','travel'].includes(offerFilters.type)&&offerFilters.category==='all'
    ?airfareRows.filter(row=>['all',row.airline.id].includes(offerFilters.store)):[];
  const onlineOfferCount=onlineOffers.length+retailRows.online.length+airfareRows.length;
  const offlineOfferCount=offlineOffers.length+retailRows.offline.length;

  const findGroups=()=>{
    // One notice can be on both the Alerts and the Civics tab.
    const once=rows=>[...new Map(rows.map(row=>[row.occurrenceKey||row.id||row,row])).values()];
    const find=(label,lists,render)=>({label,render,items:searchUpAhead(once(lists.flatMap(list=>list||[])),query)});
    const cards=isOffer=>items=><GridSection items={items} colorClass={isOffer?'type-shopping':'type-event'} isOffer={isOffer} onAddToPlan={handleAddToPlan} />;
    const pictures=items=><EntertainmentStyleGrid items={items} onAddToPlan={handleAddToPlan} />;
    return [
      find('Events',[eventItems,laterItems?.events],cards(false)),
      find('Releases',[movieCards,laterItems?.movies],pictures),
      find('Offers',[onlineOffers,offlineOffers,laterItems?.onlineOffers,laterItems?.offlineOffers],cards(true)),
      find('Shop prices and flyers',[retailRows.online,retailRows.offline],items=><>
        <RetailFlyerCards items={items.filter(row=>row.kind==='flyer')} onAddToPlan={handleAddToPlan} />
        <RetailOfferCards items={items.filter(row=>!row.kind)} onAddToPlan={handleAddToPlan} />
        <StoreOfferCards items={items.filter(row=>row.kind==='store')} now={retailState.now} onAddToPlan={handleAddToPlan} /></>),
      find('Airline offers',[airfareRows.map(row=>({...row,description:`${row.airline.name} ${row.benefit}`}))],items=><AirlineOfferCards items={items} onAddToPlan={handleAddToPlan} />),
      find('Alerts and civics',[civicView.alerts,civicView.civics],items=><div className="civic-v2-grid">{items.map((row,i)=>
        <NoticeCard key={row.id||row.link||i} row={row} now={civicState.now} onAddToPlan={handleAddToPlan} />)}</div>),
      find('Holidays',[festivalCards,laterItems?.festivals],pictures),
    ];
  };

  // A page left open can be an older version of the app, which cannot show newer kinds of cards.
  const handleRefresh = () => { void loadNewAppVersion(); setRetailRefreshKey(value => value + 1); return loadData({ forceRefresh: false }); };
  const handleForceRefresh = () => { void loadNewAppVersion(); setRetailRefreshKey(value => value + 1); return loadData({ forceRefresh: true }); };

  // A failure stands above the cards. The grey lines of a first load stand below
  // the tabs and filters, so nothing jumps when they make room for the cards.
  const boundary = !hasVisibleContent && !(civicActive && (civicView.civics.length || civicView.alerts.length)) && <DataStateBoundary envelope={envelope} loading={loading} error={error}
    onRetry={handleRefresh} label="Up Ahead" emptyTitle="No matching dated items"
    emptyMessage="Check the official sources in Alerts and Offers for current notices and deals."
    errorTitle="Up Ahead unavailable"
    errorMessage={error || 'Unable to load Up Ahead.'}
    allowDegraded={false} treatEmptyAsReady={false} showMeta={true} showBanner={false} />;

  // Navigation to independent Civic/Alert/Offer modules must remain available
  // while the general Up Ahead acquisition is pending.

  // On a phone or tablet the line below the title says both of these.
  const rightElementUI = isWebView && (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      {isRefreshing && <div className="scanning-indicator" style={{ fontSize: 'var(--nw-small)', color: 'var(--accent-primary)' }}>Scanning...</div>}
      {data && <DataStatePill mode={modeStr} label={modeLabel} />}
    </div>
  );

  return (
    <PlanActionsContext.Provider value={planActions}>
    <div className="page-container up-ahead-page nw-themed">
      <PullIndicator distance={pullDistance} />

      <Header
        title="Up Ahead"
        icon="🗓️"
        loadingPhase={loadingPhase}
        actions={rightElementUI}
        shellRuntimeProps={shellRuntimeProps}
      />

      <div className="ua-status">
        {isRefreshing ? (
          <p><span className="loading__spinner" aria-hidden="true"></span> Scanning horizon...</p>
        ) : (
          <>
            <p><span>{modeLabel || (isStaticHost ? 'Snapshot' : 'Live Feed')} • {locationLabel}</span>
              {upAheadTimeMs(data?.fetchedAt)>0
                ? <span>Checked <time className="ua-publication-clock" title={new Date(upAheadTimeMs(data.fetchedAt)).toLocaleString()} dateTime={new Date(upAheadTimeMs(data.fetchedAt)).toISOString()}>{shortCheckedTime(upAheadTimeMs(data.fetchedAt))}</time></span>
                : <span>{loading ? 'Checking the feed…' : '\u00a0'}</span>}</p>
            <button onClick={handleRefresh} className="nw-icon-btn" title="Refresh Up Ahead" aria-label="Refresh Up Ahead">🔄</button>
            <button onClick={handleForceRefresh} className="nw-btn nw-btn--compact" title="Check for new items and keep your active list">Force Refresh</button>
          </>
        )}
      </div>

      <main className="main-content">
        {error && hasVisibleContent && (
          <div className="ua-storage-alert" role="status" aria-live="polite">{error}</div>
        )}
        {civicActive && noteOnSources}
        {watchlistError && (
          <div className="ua-storage-alert" role="status" aria-live="polite">
            {watchlistError}
          </div>
        )}

        <UpAheadSearchBox value={search} onChange={setSearch} />
        <div className="ua-view-toggle scrollable-tabs">
          <button className={`ua-toggle-btn ${view === 'plan' ? 'active' : ''}`} onClick={() => setView('plan')} title="Suggested">✨ Suggested</button>
          <button className={`ua-toggle-btn ${view === 'offers' ? 'active' : ''}`} onClick={() => setView('offers')} title="Offers">🏷️ Offers{(onlineOfferCount + offlineOfferCount) > 0 && <span className="ua-tab-count">{onlineOfferCount + offlineOfferCount}</span>}</button>
          <button className={`ua-toggle-btn ${view === 'movies' ? 'active' : ''}`} onClick={() => setView('movies')} title="Releases">🎬 Release{movieCards.length > 0 && <span className="ua-tab-count">{movieCards.length}</span>}</button>
          <button className={`ua-toggle-btn ${view === 'events' ? 'active' : ''}`} onClick={() => setView('events')} title="Events">{'🎫 Events'}{eventItems.length > 0 && <span className="ua-tab-count">{eventItems.length}</span>}</button>
          <button className={`ua-toggle-btn ${view === 'alerts' ? 'active' : ''}`} onClick={() => setView('alerts')} title="Alerts">🚨 Alerts{civicView.alerts.length > 0 && <span className="ua-tab-count">{civicView.alerts.length}</span>}</button>
          <button className={`ua-toggle-btn ${view === 'festivals' ? 'active' : ''}`} onClick={() => setView('festivals')} title="Holidays">🎉 Holidays{festivalCards.length > 0 && <span className="ua-tab-count">{festivalCards.length}</span>}</button>
          <button className={`ua-toggle-btn ${view === 'feed' ? 'active' : ''}`} onClick={() => setView('feed')} title="Civics">🏛️ Civics{civicView.civics.length > 0 && <span className="ua-tab-count">{civicView.civics.length}</span>}</button>
          <Maintenance><button
            type="button"
            className="ua-toggle-btn ua-quality-btn"
            onClick={() => setShowDiagnostics(true)}
            title="Diagnostics"
            style={{
              border: '1px solid rgba(139, 148, 158, 0.35)',
              background: 'rgba(13, 17, 23, 0.72)',
              color: 'var(--txt, #fff)',
              borderRadius: '999px',
              padding: '4px 10px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontWeight: '700',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={e => e.currentTarget.style.borderColor = 'rgba(0, 212, 170, 0.42)'}
            onMouseLeave={e => e.currentTarget.style.borderColor = 'rgba(139, 148, 158, 0.35)'}
          >
            <span>🏅</span>
            <strong>{upAheadEvidence?.qualityScore || 0}</strong>
          </button></Maintenance>
          {import.meta.env.DEV && (
            <button
              onClick={async () => {
                const { runPlannerBenchmark } = await import('../benchmarks/runPlannerBenchmark.js');
                const results = await runPlannerBenchmark();
                console.info(`Planner Benchmark: ${results.summary}`);
              }}
              style={{ fontSize: 'var(--type-tiny)', padding: '4px 8px', marginLeft: '8px' }}
            >
              🧪 Benchmark
            </button>
          )}
        </div>

        {showDiagnostics && (
          <aside className="ua-diagnostics-modal" role="dialog" aria-modal="true" aria-label="Up Ahead diagnostics">
            <div className="ua-diagnostics-modal__backdrop" onClick={() => setShowDiagnostics(false)} />
            <section className="ua-diagnostics-modal__sheet">
              <div className="ua-diagnostics-modal__header">
                <div>
                  <div className="ua-diagnostics-modal__eyebrow">Up Ahead diagnostics</div>
                  <h2>Coverage and briefing details</h2>
                </div>
                <button type="button" className="ua-diagnostics-modal__close" onClick={() => setShowDiagnostics(false)} aria-label="Close diagnostics">✕</button>
              </div>
              <UpAheadEvidencePanel evidence={upAheadEvidence} />
              <UpAheadBriefingPanel briefing={upAheadBriefing} />
            </section>
          </aside>
        )}

        {!loading && boundary}

        {view === 'search' && <UpAheadSearchResults query={query} groups={findGroups()} loading={loading || civicState.loading || retailState.loading} />}

        {view === 'plan' && (
          <div className="ua-tab-view">
            <ProgressBar active={loading || isRefreshing} style={{ marginBottom: '10px', borderRadius: '4px' }} />
            {/* Suggested is the automatic, cross-category feed (releases, events,
                festivals, offers, civic). The planner itself is manual-add only. */}
            {placeBar(null)}
            {suggestionsReady && noteOnSources}
            <GridSection
              items={suggestionsReady ? suggestedItems : []}
              showRelated
              colorClass="type-event"
              emptyMessage={suggestionsReady ? 'No suggestions right now. Pull to refresh.' : 'Loading suggestions…'}
              onAddToPlan={handleAddToPlan}
            />
          </div>
        )}

        {view === 'movies' && <div className="ua-tab-view"><ProgressBar active={loading || isRefreshing} />
          {placeBar('releases')}
          {releases.bar}
          {noteOnSources}
          <HorizonSection category="movies" items={releases.lists[0]} later={releases.lists[1]} beyond={releases.active ? 0 : beyondCounts?.movies}>
            {items => <EntertainmentStyleGrid items={items} roundupsFrom={items.findIndex(isReleaseRoundup)} emptyMessage={releases.empty(emptyMessages.movies)} onAddToPlan={handleAddToPlan} />}
          </HorizonSection>
          {[movieCards, laterItems?.movies].flat().some(item => item?.sourceGroup === 'tmdb') && <TmdbCredit />}</div>}
        {view === 'offers' && (
          <div className="ua-tab-view">
            <ProgressBar active={loading || isRefreshing} />
            {placeBar('offers')}
            <div className="ua-offer-subtabs" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px', padding: '0 8px' }}>
              <button
                className={`ua-toggle-btn ${offerMode === 'online' ? 'active' : ''}`}
                onClick={() => setOfferMode('online')}
                title="Online offers (e-commerce & airlines)"
              >
                🛒 Online{onlineOfferCount > 0 && <span className="ua-tab-count">{onlineOfferCount}</span>}
              </button>
              <button
                className={`ua-toggle-btn ${offerMode === 'offline' ? 'active' : ''}`}
                onClick={() => setOfferMode('offline')}
                title="Local offline offers near your locations"
              >
                📍 Offline{offlineOfferCount > 0 && <span className="ua-tab-count">{offlineOfferCount}</span>}
              </button>
            </div>
            <OfferFilters filters={offerFilters} locations={offerPlaces} channel={offerMode} onChange={offers=>updateUpAhead({...upAheadSettings,offers})} />
            {!UNPRICED_TYPES.includes(offerFilters.type) && <RetailOffersPanel key={offersKey} pageSize={OFFERS_PER_PAGE} filters={offerFilters} onClearFilters={()=>updateUpAhead({...upAheadSettings,offers:{...ALL_OFFERS,area:offerFilters.area}})} enabled={shoppingEnabled} locations={offerPlaces} channel={offerMode} state={retailState} onAddToPlan={handleAddToPlan} />}
            <AirlineOfferCards items={shownAirfares} onAddToPlan={handleAddToPlan} />
            {shownOffers(offerMode === 'online' ? onlineOffers : offlineOffers).length > 0 && <>
              <h3>Reported sale events</h3>
              {offerMode === 'offline' && <p className="ua-retail-note">From news reports. Check that your branch takes part.</p>}
              <GridSection key={offersKey} pageSize={OFFERS_PER_PAGE} items={shownOffers(offerMode === 'online' ? onlineOffers : offlineOffers)} colorClass="type-shopping" isOffer={true} onAddToPlan={handleAddToPlan} />
            </>}
            {shownOffers(laterItems?.[`${offerMode}Offers`]).length > 0 && <>
              <h3>Announced for later</h3>
              <GridSection key={offersKey} pageSize={OFFERS_PER_PAGE} items={shownOffers(laterItems[`${offerMode}Offers`])} colorClass="type-shopping" isOffer={true} onAddToPlan={handleAddToPlan} />
            </>}
            {noteOnSources}
            <OfferDirectory filters={offerFilters} locations={offerPlaces} channel={offerMode} now={retailState.now} />
          </div>
        )}
        {view === 'events' && <div className="ua-tab-view"><ProgressBar active={loading || isRefreshing} />
          {placeBar('events')}
          <LocalCoverage data={data} settings={upAheadSettings} locations={placesFor('events')} categories={['events']} />
          {events.bar}
          {noteOnSources}
          <HorizonSection category="events" items={events.lists[0]} later={events.lists[1]} beyond={events.active ? 0 : beyondCounts?.events}>
            {items => <GridSection key={JSON.stringify([placesFor('events'), upAheadSettings?.filters?.events, order])} pageSize={EVENTS_PER_PAGE}
              {...orderEvents(items, order)} showRelated colorClass="type-event" emptyMessage={events.empty(emptyMessages.events)} onAddToPlan={handleAddToPlan} />}
          </HorizonSection></div>}
        {view === 'alerts' && <div className="ua-tab-view"><ProgressBar active={loading || isRefreshing} />
          {placeBar('alerts')}
          {alerts.bar}
          <CivicPanel key={JSON.stringify([placesFor('alerts'), upAheadSettings?.filters?.alerts])} pageSize={ALERTS_PER_PAGE} alwaysShown={orderedAlerts.urgent} items={orderedAlerts.items} filtered={alerts.active} state={civicStateFor('alerts')} channel="alerts" emptyMessage={alerts.empty(emptyMessages.alerts)} onAddToPlan={handleAddToPlan} />
          <UpAheadSourceDirectory data={data} settings={upAheadSettings} locations={placesFor('alerts')} channel="alerts" /></div>}

        {view === 'festivals' && (
          <div className="ua-tab-view">
            <ProgressBar active={loading || isRefreshing} />
            <p className="ua-source-context">Tamil Nadu dates come from the government gazette. Other Indian states show the Reserve Bank of India’s bank holiday lists, in RBI’s own wording, so one entry can name festivals of several states. RBI leaves out holidays that fall on a Sunday. Oman 2027 dates are provisional until announced. Check the source before booking.</p>
            {placeBar('holidays', <button type="button" className="nw-btn" onClick={() => loadData({ forceRefresh: true })}>Refresh holidays</button>)}
            {unpublishedHolidayLists(placesFor('holidays')).map(row => <p key={row.year} className="ua-source-context" role="note">
              The app does not have an RBI {row.year} list for {row.places.join(', ')} yet, so those dates are missing here.</p>)}
            {holidays.bar}
            <HorizonSection category="festivals" items={holidays.lists[0]} later={holidays.lists[1]} beyond={holidays.active ? 0 : beyondCounts?.festivals}>
              {items => <EntertainmentStyleGrid items={items} emptyMessage={holidays.empty(emptyMessages.festivals)} onAddToPlan={handleAddToPlan} />}
            </HorizonSection>
          </div>
        )}

        {view === 'feed' && (
          <div className="ua-tab-view">
            <ProgressBar active={loading || isRefreshing} />
            {placeBar('civics')}
            <LocalCoverage data={data} settings={upAheadSettings} locations={placesFor('civics')} categories={['civic']} />
            {civics.bar}
            <CivicPanel items={civics.lists[0]} filtered={civics.active} state={civicStateFor('civics')} channel="civics" emptyMessage={civics.empty(emptyMessages.civic)} onAddToPlan={handleAddToPlan} />
          </div>
        )}
        {loading && boundary}
        {(view === 'festivals' || view === 'search') && noteOnSources}
      </main>
      {menuItem && <PlanChoiceSheet item={menuItem} onPickDay={planOnDay} onDismiss={handleRemoveFromPlan} onClose={() => setMenuItem(null)} />}
      <ActionToast toast={toast} onUndo={undoToast} onClose={closeToast} />
    </div>
    </PlanActionsContext.Provider>
  );
}

export default UpAheadPage;
