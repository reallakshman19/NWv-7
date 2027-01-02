import React,{useMemo,useState,useRef,useSyncExternalStore} from 'react';
import Header from '../Header.jsx';
import {useMaintenance} from '../../hooks/useMaintenance.js';
import PullIndicator from '../PullIndicator.jsx';
import {usePullToRefresh} from '../../hooks/usePullToRefresh.js';
import {useNews} from '../../context/NewsContext.jsx';
import {useSettings} from '../../context/SettingsContext.jsx';
import {useShellRuntimeProps} from '../../viewModels/useShellRuntimeProps';
import {sectionPreferenceKey} from '../../data/orchestrator/appSectionsRequest.js';
import {fingerprintPreference} from '../../services/sectionRefreshState.js';
import {insightReaderSettings} from '../../services/insightHistoryPolicy.js';
import insightPolicy from '../../../config/insight_policy.json';
import {selectStoryFirstEdition} from '../../services/insightStoryFirstPublication.js';
import {useStoryFirstDetail} from '../../hooks/useStoryFirstPublication.js';
import {useProductionReadiness} from '../../hooks/useProductionReadiness.js';
import InsightDayTimeline from './InsightDayTimeline.jsx';
import {filterPublishedDays} from '../../services/insightDailyAngles.js';
import '../../styles/InsightBriefing.css';
import '../../styles/InsightReaderTypography.css';
import InsightSourceRevisions from './InsightSourceRevisions.jsx';
import './InsightStoryEvolution.css';
import InsightEditorialSettings from './InsightEditorialSettings.jsx';
import {useInsightEditorialPool} from '../../hooks/useInsightEditorialPool.js';
import InsightKnowledgeSummary from './InsightKnowledgeSummary.jsx';
import InsightEvolutionEvidence from './InsightEvolutionEvidence.jsx';
import InsightReaderMedia from './InsightReaderMedia.jsx';
import InsightRelatedCoverage from './InsightRelatedCoverage.jsx';
import InsightIdentifierVenn from './InsightIdentifierVenn.jsx';
import {relatedCoverageForEdition} from '../../services/insightRelatedCoverage.mjs';
import {insightDatasetBase} from '../../utils/publicationUrls.js';
import recoveryPolicy from '../../../config/dataset_recovery.json';
import {classifyEditionFreshness,sourceFreshnessMinutes} from '../../services/newsIntelligence/editionFreshness.mjs';
import {storyFirstMediaRow} from '../../services/insightStoryFirstMedia.js';
// Same layout breakpoint as InsightBriefing.css; no user-agent guessing.
const mobileQuery='(max-width:767px)';
const mobileSnapshot=()=>typeof window!=='undefined'&&window.matchMedia(mobileQuery).matches;
function subscribeMobile(notify){const media=window.matchMedia(mobileQuery);media.addEventListener('change',notify);return()=>media.removeEventListener('change',notify);}
export default function InsightStoryFirstReader({publication}){
 // Rolling intelligence is authoritative on its own. Only the old manifest
 // contract subscribes to the changing Main news envelope.
 return publication.manifest.selectionMode==='rolling-evidence'
  ?<StoryReader publication={publication}/>
  :<LegacyRankReader publication={publication}/>;
}
function LegacyRankReader({publication}){
 const news=useNews();
 return <StoryReader publication={publication} authority={news?.envelope?.data?.insightRankAuthority}/>;
}
function StoryReader({publication,authority}){
 const maintenance=useMaintenance();
 const pull=usePullToRefresh(publication.refresh);
 const {settings}=useSettings(),shellRuntimeProps=useShellRuntimeProps();
 const prefs=insightReaderSettings(settings.insight);
 const fingerprint=fingerprintPreference(sectionPreferenceKey(settings));
 const manifest=publication.manifest;
 const privateReview=manifest.reviewedRankedPreview?.version===1&&manifest.reviewedRankedPreview.published===false;
 const personal=useInsightEditorialPool(manifest,!privateReview&&manifest.selectionMode==='rolling-evidence'&&manifest.preferenceFingerprint===fingerprint);
 // A different producer preference profile must not silently impersonate
 // the user's ranking. Allow the actual published edition on explicit request.
 const [showPublished,setShowPublished]=useState(false);
 const incompatible=manifest.preferenceFingerprint!==fingerprint;
 const referenceOnly=incompatible&&showPublished;
 const edition=useMemo(()=>selectStoryFirstEdition(personal.stories?{...manifest,stories:personal.stories}:manifest,referenceOnly?null:authority,referenceOnly?manifest.preferenceFingerprint:fingerprint),[manifest,authority,fingerprint,personal.stories,referenceOnly]);
 const [selected,setSelected]=useState(null),[mobileDetail,setMobileDetail]=useState(false),[focusAngle,setFocusAngle]=useState(null);
 const [alternate,setAlternate]=useState(null);
 const listRef=useRef(null),headingRef=useRef(null);
 const related=useMemo(()=>edition.provenance==='rolling-reference'?relatedCoverageForEdition(edition.stories):null,[edition]);
 const current=edition.stories.find(s=>s.id===selected)||edition.stories[0];
 const mobile=useSyncExternalStore(subscribeMobile,mobileSnapshot,()=>false);
 const showReader=!mobile||mobileDetail;
 // Preserve stable media props across detail fetches and disclosure updates.
 const mediaById=useMemo(()=>new Map(edition.stories.map(story=>[story.id,storyFirstMediaRow(story)])),[edition.stories]);
 const alternateStory=current?.alternateBriefings?.find(s=>s.id===alternate);
 const shownStory=alternateStory||current;
 const alternateMedia=useMemo(()=>storyFirstMediaRow(alternateStory),[alternateStory]);
 const shownMedia=alternateStory?alternateMedia:mediaById.get(current?.id);
 const {detail,loading,error,retry}=useStoryFirstDetail(showReader?shownStory:null);
 const compareStories=useMemo(()=>[...edition.stories,...(current?.alternateBriefings??[])],[edition.stories,current]);
 const cutoff=manifest.referenceMs-prefs.historyHours*3600000;
 // Producer already projected the full configured window. Only a shorter
 // or legacy publication needs local retention projection (no NLP/model).
 const visibleDays=useMemo(()=>detail?.fullWindowProjected===true&&detail.historyHours===prefs.historyHours?detail.days:filterPublishedDays(detail?.days,cutoff),[detail,cutoff,prefs.historyHours]);
 useProductionReadiness('insight-content',false);
 const choose=story=>{setSelected(story.id);setMobileDetail(true);setFocusAngle(null);setAlternate(null);};
 const openRelated=story=>{choose(story);requestAnimationFrame(()=>headingRef.current?.focus());};
 const back=()=>{setMobileDetail(false);requestAnimationFrame(()=>listRef.current?.querySelector('[aria-current="true"]')?.focus({preventScroll:true}));};
 const published=edition.provenance!=='current-rank';
 const stages=classifyEditionFreshness({status:publication.status,manifest,observedAt:Math.max(publication.observedAt,publication.statusObservedAt??0),
  cached:publication.cached,error:publication.error,readerDigest:publication.readerDigest,maxAgeHours:insightPolicy.freshMaxAgeHours,sourceMaxAgeMinutes:sourceFreshnessMinutes(recoveryPolicy)});
 const dataRoute=delivery=>delivery?new URL(delivery.url,globalThis.location.href).origin===globalThis.location.origin?'App publication':'Independent publication':'Not verified';
 const age=t=>t?Math.max(0,Math.floor((stages.observedAt-t)/60000))+' min ago':'unknown';
 const stale=publication.observedAt-manifest.referenceMs>insightPolicy.freshMaxAgeHours*3600000;
 return <div className="page-container insight-page">
  <PullIndicator distance={pull.pullDistance} refreshing={pull.refreshing}/>
  <Header title="Insight" stateLabel={privateReview?'Private review':!maintenance?undefined:published?'Published intelligence':'Current ranking'} stateType={published?'stale':'live'} shellRuntimeProps={shellRuntimeProps} actions={<button type="button" className="header__action-btn" aria-label="Refresh Insight publication" onClick={publication.refresh}>↻</button>}/>
  <div className="modern-container" data-insight-readiness="content" data-insight-source="story-first-publication" data-insight-provenance={edition.provenance}>
   <div className={'ib-root ib-story-first'+(mobileDetail?' ib-detail-open':'')} data-reading-size={prefs.readingSize} data-insight-briefing>
    <div className="ib-layout">
     <section ref={listRef} className="ib-list" aria-label="Ranked events">
      <h2>Top insights <span className="ib-meta">{edition.stories.length} stories</span></h2>
      <p className="ib-meta">{edition.provenance==='rolling-reference'?'Recent Top Stories coverage':published?'Published Top Stories coverage':'Current Top Stories ranking'} · {edition.rankedAt?new Date(edition.rankedAt).toLocaleString():''} · {edition.rankedCount} ranked reports</p>
      {privateReview&&<p className="ib-meta" data-insight-private-review>{manifest.reviewedRankedPreview.projection==='display-boundary'?'Private replay. Source evidence was captured after this edition; grouping is applied after ranking.':'Private review. The ranked list is fixed for this replay.'}</p>}
      {maintenance&&!privateReview&&manifest.rankCoverage&&<details className="ib-meta"><summary>About this edition</summary>{manifest.rankCoverage.editionCount} news editions reviewed · {manifest.rankCoverage.candidateCount} previously ranked reports · {manifest.candidatePool?.issueCount??manifest.candidatePool?.count} topics available</details>}
      {maintenance&&!privateReview&&<details className="ib-meta"><summary>Refresh status — acquisition: {stages.acquisition}; publication: {stages.publication}; reader: {stages.reader}</summary>
        <p>Insight acquisition: {stages.nativeAcquisition} · {stages.nativeAcquiredAt?new Date(stages.nativeAcquiredAt).toLocaleString():'unknown'} · {age(stages.nativeAcquiredAt)}</p>
        <p>Main acquisition: {stages.mainAcquisition} · {stages.mainAcquiredAt?new Date(stages.mainAcquiredAt).toLocaleString():'unknown'} · {age(stages.mainAcquiredAt)}</p>
        {stages.mainAcquisition==='stale'&&<p role="status">Main ranking input is overdue. New Insight reports cannot supply a new Main ranking.</p>}
        <p>Edition sealed: {stages.decisionAt?new Date(stages.decisionAt).toLocaleString():'unknown'}</p>
        <p>Publication status checked: {stages.statusCheckedAt?new Date(stages.statusCheckedAt).toLocaleString():'unknown'}</p>
        <p>Reader served edition: {stages.servedReferenceMs?new Date(stages.servedReferenceMs).toLocaleString():'unknown'} · {stages.receiptMatch===true?'digest verified':stages.receiptMatch===false?'digest mismatch':'digest unverified'}</p>
        <p>Reader checked: {new Date(publication.observedAt).toLocaleString()}</p>
        <p>Data delivery: {dataRoute(publication.delivery)}{publication.delivery?.committedAt?' · committed '+new Date(publication.delivery.committedAt).toLocaleString():''}</p>
        <p>Status delivery: {dataRoute(publication.statusDelivery)}</p>
        {!insightDatasetBase()&&<p>Using the app's published snapshot. Independent delivery is not configured for this deployment.</p>}
       </details>}
       {(stale||publication.cached||publication.error||!manifest.semanticAvailable)&&<span title={publication.error||(stale?'Historical publication; latest update unavailable':publication.cached?'Cached publication; freshness may be reduced':'Semantic candidate retrieval unavailable in this edition')} aria-label="Publication warning">⚠</span>}
      {edition.provenance==='incompatible-preferences'&&<p>Published ranking uses a different news preference profile. Current evidence is not yet available. <button type="button" onClick={()=>setShowPublished(true)}>Read published reference</button></p>}
      {publication.previous&&<p role="status">Reading the previous published edition. <button type="button" onClick={publication.refresh}>Try latest edition</button></p>}
      {referenceOnly&&<p role="status">Reading the published reference, not your personal ranking. <button type="button" onClick={()=>{setShowPublished(false);setMobileDetail(false);}}>Return to my preferences</button></p>}
      {maintenance&&!privateReview&&!referenceOnly&&manifest.candidatePool&&manifest.editorialPolicy&&edition.provenance==='rolling-reference'&&<InsightEditorialSettings publishedWeights={manifest.editorialPolicy.weights} activeWeights={personal.requestedWeights} count={manifest.candidatePool.count} loading={personal.loading} error={personal.error} onApply={personal.apply} onReset={personal.reset}/>}
      {!edition.stories.length&&edition.provenance!=='incompatible-preferences'&&<p>No source-supported distinct contributions in this available edition.</p>}
      {edition.stories.map((story,i)=><div key={story.id} className={'ib-story-card'+(current?.id===story.id?' ib-story-card-selected':'')}>
       <button type="button" className="ib-event" aria-current={current?.id===story.id?'true':undefined} onClick={()=>choose(story)}>
        <strong className="ib-story-headline">{i+1}. {story.rankedTitle||story.title}</strong>
        <span className="ib-meta" data-top-story-rank={story.topRank} data-insight-angle-count={story.angleCount}>{story.topRankAt?'Previously in Top Stories #'+story.topRank+' ('+new Date(story.topRankAt).toLocaleDateString()+')':story.topRank?'Top Stories #'+story.topRank:'Verified development of a previously ranked story'} · {story.editorialEvidence?story.editorialEvidence.contributions+' reported details':story.angleCount+' angles'}{Number.isInteger(story.dayCount)?' · '+story.dayCount+' days':''}{story.alternateBriefings?.length?' · '+(story.alternateBriefings.length+1)+' briefings':''}</span>

       </button>
       {prefs.showImages&&(!mobile||!mobileDetail)&&<InsightReaderMedia row={mediaById.get(story.id)} placement="list" decodeBeforeReveal/>}
      </div>)}
     </section>
     <section className="ib-reader">
      <button className="ib-back" type="button" onClick={back}>← All stories</button>
      {current&&showReader&&<article className="ib-detail" aria-label="Event briefing" data-insight-briefing-id={shownStory.id} data-insight-loaded-detail-id={detail?.id}>
       <div className="ib-story-heading">
        <h2 ref={headingRef} tabIndex={-1}>{shownStory.title}</h2>
        {prefs.showImages&&<InsightReaderMedia row={shownMedia} placement="detail" eager decodeBeforeReveal/>}
       </div>
       {current.reviewedCoverage&&<ReviewedBriefings key={current.id} lead={current} selected={shownStory.id} onOpen={id=>{
        setAlternate(id===current.id?null:id);setFocusAngle(null);
        requestAnimationFrame(()=>headingRef.current?.focus());
       }}/>}
       {!current.reviewedCoverage&&current.alternateBriefings?.length>0&&<details className="ib-coverage-note"><summary>Other angles on this issue ({current.alternateBriefings.length})</summary><p className="ib-meta">{current.episodeStatus==='source-supported'?'These briefings cover the same incident. Updates and reactions retain their own sources and dates.':'Explore different reports on this issue. Each briefing retains its own sources.'}</p>{[current,...current.alternateBriefings].map(s=><p key={s.id}><button type="button" aria-pressed={shownStory.id===s.id} onClick={()=>{setAlternate(s.id===current.id?null:s.id);setFocusAngle(null);}}>{s.title}</button>{s.angleLabels?.length>0&&<span className="ib-meta"> · {s.angleLabels.join(', ')}</span>}</p>)}</details>}
       {!alternateStory&&<InsightRelatedCoverage key={current.id} matches={related?.get(current.id)} stories={edition.stories} onOpen={openRelated}/>}
       <InsightIdentifierVenn key={shownStory.id+':'+manifest.referenceMs} story={shownStory} detail={detail} stories={compareStories} recommended={related?.get(current.id)}/>
       {!alternateStory&&current.originSummary?<details className="ib-meta"><summary>{current.reportCount} reports · view sources</summary><span className="ib-meta">{current.originSummary.creditedAgencies.length} credited agencies · {current.originSummary.publisherEstimates.length} likely original publishers · {current.originSummary.unverifiedReports} reports with unclear origin · {current.reportCount} reports <span title="These are source-evidence categories, not proof of independent journalism">ⓘ</span></span></details>:!alternateStory&&Number.isInteger(current.originCount)&&<span className="ib-meta">{current.originCount} estimated reporting sources · {current.reportCount} reports</span>}
       {!alternateStory&&current.editorialScore&&manifest.editorialPolicy&&<details className="ib-coverage-note"><summary>Why this story · priority score {(current.editorialScore.score*100).toFixed(0)}/100</summary>{Object.entries(current.editorialScore.values).map(([name,value])=><p key={name} className="ib-meta">{name.replace(/([A-Z])/g,' $1')} · {Math.round(value*100)}% evidence score × {Math.round(((personal.weights||manifest.editorialPolicy.weights)[name]||0)*100)}% weight</p>)}{current.ageRanking&&<p className="ib-meta">Age day {current.ageRanking.day??'unknown'} · base issue position {current.ageRanking.baseRank} · +{current.ageRanking.penalty} age penalty · adjusted priority {current.ageRanking.adjustedRank}. A source-backed reported change can restart ageing.</p>}<p className="ib-meta">This score reflects story priority, not the accuracy of the reporting.</p></details>}
       {detail&&<InsightKnowledgeSummary knowledge={detail.knowledgeState} milestones={detail.reportedMilestones} cutoff={cutoff}/>}
       {detail&&<p className="ib-coverage-note">{visibleDays.length} day{visibleDays.length===1?'':'s'} of reporting{visibleDays.length<=1?' — no earlier development identified in this period.':'. Dates indicate when reports were published.'}</p>}
       <details className="ib-meta"><summary>Explore different angles</summary><div className="ib-headline-angles">{(detail?.angleLabels||shownStory.angleLabels||[]).map(label=><button type="button" key={label} className="ib-angle-label" onClick={()=>setFocusAngle(old=>old===label?null:label)}>{label}</button>)}</div></details>
       {loading&&<p role="status">Loading story details…</p>}
       {error&&<p role="status">Story details unavailable. <button type="button" onClick={retry}>Retry</button>{!publication.previous&&<> <button type="button" onClick={publication.openPrevious}>Open previous edition</button></>}</p>}
       {detail&&<InsightDayTimeline key={shownStory.id+':'+cutoff} days={visibleDays} information={detail.information} cutoff={cutoff} evidenceMode="source-witnessed" focusAngle={focusAngle} timelineLimit={prefs.timelineLimit} summaryLimit={prefs.summaryLimit}/>}
       {detail&&<InsightEvolutionEvidence evolution={detail.evolution} days={visibleDays}/>}
       {detail&&<InsightSourceRevisions revisions={detail.revisions} cutoff={cutoff}/>}
      </article>}
     </section>
    </div>
   </div>
  </div>
 </div>;
}

function ReviewedBriefings({lead,selected,onOpen}){
 const [query,setQuery]=useState('');
 const items=[lead,...(lead.alternateBriefings??[])];
 const words=query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
 const visible=items.filter(s=>words.every(w=>s.title.toLocaleLowerCase().includes(w)));
 return <details className="ib-coverage-note" data-insight-reviewed-coverage>
  <summary>Briefings on this incident ({items.length})</summary>
  <p className="ib-meta">The lead and matched earlier coverage keep their own sources and dates. Earlier briefings do not occupy another ranked slot.</p>
  {selected!==lead.id&&<button type="button" onClick={()=>onOpen(lead.id)}>Back to lead briefing</button>}
  <label className="ib-meta">Filter briefings <input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  {query&&<p role="status">{visible.length} matching briefing{visible.length===1?'':'s'}</p>}
  <ul>{visible.map(s=><li key={s.id}><button type="button" data-insight-open-briefing={s.id} aria-pressed={s.id===selected} onClick={()=>onOpen(s.id)}>{s.title}</button>{s.id===lead.id&&<span className="ib-meta"> · Lead</span>}</li>)}</ul>
 </details>;
}
