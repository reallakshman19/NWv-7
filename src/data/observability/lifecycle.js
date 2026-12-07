import {resolvePolicy,PAGE_DEPENDENCIES,PAGE_OPTIONAL_DEPENDENCIES} from './policies.js';
import {timestamp} from './contracts.js';
import {evaluateMarketClock} from './marketClock.js';
export const initialState = () => ({
  phase:'unknown', firstFailureAt:null, lastAttemptAt:null,lastSuccessAt:null,
  lastProducerAt:null,lastSequence:null,consecutiveFailures:0,consecutiveSuccesses:0,
  usable:null,coverage:'unknown',delivery:'unknown',activeSpans:[],activeSpanStarts:{},recentCompletedSpans:[],incident:null,
  retired:false,lastResultAt:null,lastResultVersion:0,lastResultStartedAt:null,lastSourceObservedAt:null,nextExpectedAt:null,lastOutcome:'unknown',reasonCodes:[],
});
const terminal = new Set(['success','empty','partial','failed','unknown']);
function clockEvidence(s,p,now){
 const producer=timestamp(s.lastProducerAt),validClock=producer!==null&&producer<=now+300000;
 const age=validClock?Math.max(0,now-producer):null;
 const required=p.staleAfterMs!==null||p.expiredAfterMs!==null;
 const market=s.marketClockPolicy?evaluateMarketClock(s.marketClockPolicy,s.producerClockLabel,now):null;
 const expired=age!==null&&p.expiredAfterMs!==null&&age>=p.expiredAfterMs;
 const stale=age!==null&&p.staleAfterMs!==null&&age>=p.staleAfterMs;
 const missing=market?.severity==='unknown'||required&&!validClock;
 const explicitlyStale=s.reasonCodes.some(code=>['FRESH-01','FRESH-02','FRESH-03','FRESH-04','FRESH-05','FRESH-06','FRESH-07','REC-03'].includes(code));
 return {producer,age,expired,stale,missing,market,current:!expired&&!stale&&!missing&&!explicitlyStale&&(!market||market.freshness==='current')};
}
export function reduceLifecycle(previous, receipt, policyOverride={}) {
  const p = resolvePolicy(receipt.moduleId,policyOverride);
  const s = {...(previous||initialState())};
  const t = timestamp(receipt.observedAt);
  if(t===null) return s;
  const span = receipt.spanId;
  if(receipt.outcome==='started') {
    // Priority transfer can deliver a terminal receipt before its queued start.
    if((s.recentCompletedSpans||[]).some(row=>row.span===span&&row.session===receipt.sessionId&&row.at>=t)||s.lastResultAt!==null&&t<=s.lastResultAt-120000)return s;
    // Bounded active operations; the caller emits completion even on rejection.
    const previousStarts=s.activeSpanStarts||{};
    s.activeSpans=[...new Set([...s.activeSpans,span])].filter(id=>id===span||!previousStarts[id]||t-previousStarts[id]<120000).slice(-64);
    s.activeSpanStarts=Object.fromEntries(s.activeSpans.map(id=>[id,id===span?t:previousStarts[id]??t]));
    s.lastAttemptAt=Math.max(s.lastAttemptAt||0,t);
    return s;
  }
  s.activeSpans=s.activeSpans.filter(id=>id!==span);
  s.activeSpanStarts=Object.fromEntries(s.activeSpans.map(id=>[id,s.activeSpanStarts?.[id]??t]));
  // Retain a small closure ledger even for a superseded/out-of-order result.
  // An older queued start must not reopen a finished span after priority transfer.
  if(span&&span!=='unknown'&&(terminal.has(receipt.outcome)||['cancelled','superseded','skipped'].includes(receipt.outcome))){
    const closed=s.recentCompletedSpans||[],prior=closed.find(row=>row.span===span&&row.session===receipt.sessionId);
    if(!prior||t>prior.at)s.recentCompletedSpans=[...closed.filter(row=>row!==prior),{span,session:receipt.sessionId,at:t}].slice(-64);
  }
  if(!terminal.has(receipt.outcome)) return s;
  // An earlier completion is historical only; never replace a newer result.
  if(s.lastResultAt!==null && (t<s.lastResultAt || (t===s.lastResultAt&&receipt.sessionId===s.lastSessionId&&receipt.sequence!=null&&s.lastSequence!=null&&receipt.sequence<=s.lastSequence)))return s;
  const sourceAt=timestamp(receipt.sourceObservedAt);
  // Repeated publication downloads must not count the same producer attempt twice.
  if(sourceAt!==null&&s.lastSourceObservedAt!==null&&sourceAt<=s.lastSourceObservedAt)return s;
  const startedAt=timestamp(receipt.startedAt)??t;
  if(s.lastResultStartedAt!==null&&startedAt<s.lastResultStartedAt)return s;
  if(sourceAt!==null){s.lastSourceObservedAt=sourceAt;s.nextExpectedAt=timestamp(receipt.nextExpectedAt);}
  s.lastResultVersion=(s.lastResultVersion||0)+1;s.lastResultStartedAt=startedAt;s.lastResultAt=t;s.lastResultSpan=span;s.lastSequence=receipt.sequence??null;s.lastSessionId=receipt.sessionId??null;s.lastAttemptAt=Math.max(s.lastAttemptAt||0,t);
  s.lastOutcome=receipt.outcome;s.reasonCodes=receipt.reasonCodes||[];
  s.traceId=receipt.traceId;s.runId=receipt.runId;
  if(receipt.marketClockPolicy){s.marketClockPolicy=receipt.marketClockPolicy;s.producerClockLabel=receipt.producerClockLabel;}
  else {s.marketClockPolicy=null;s.producerClockLabel=receipt.producerClockLabel??null;}
  const confirmedRetirement=s.reasonCodes.includes('FEED-05');
  if(confirmedRetirement)s.retired=true;
  // Terminal receipts describe the current result, not a blend of old facts.
  // Preserve last success separately. An unknown replacement cannot inherit
  // prior usability or a full-coverage assertion. A retained delivery can
  // reuse its existing clock only when the producer did not provide another.
  s.usable=typeof receipt.usable==='boolean'?receipt.usable:null;
  s.coverage=receipt.coverage||'unknown';
  s.delivery=receipt.delivery||'unknown';
  const producer=timestamp(receipt.producerTimestamp);
  if(producer!==null||!['cache','retained'].includes(s.delivery))s.lastProducerAt=producer;
  const evidence=clockEvidence(s,p,t);
  const usableSuccess=(receipt.outcome==='success'||receipt.outcome==='empty'&&s.coverage==='full')&&receipt.usable===true&&!['partial','none'].includes(s.coverage)&&!['fallback','retained','cache'].includes(s.delivery)&&!confirmedRetirement;
  const good=usableSuccess&&evidence.current;
  const staleSuccess=usableSuccess&&!evidence.missing&&!evidence.current;
  const failure=receipt.outcome==='failed'||receipt.usable===false;
  if(good) {
    s.lastSuccessAt=sourceAt??t;s.consecutiveSuccesses++;s.consecutiveFailures=0;
    if(s.consecutiveSuccesses>=p.recoverySuccessThreshold) {
      s.phase='healthy';s.retired=false;
      if(s.incident?.state==='active')s.incident={...s.incident,state:'recovered',recoveredAt:t};
      s.firstFailureAt=null;
    } else s.phase='recovering';
  } else if(failure||receipt.outcome==='partial'||confirmedRetirement||staleSuccess||(receipt.usable===true&&(['partial','none'].includes(s.coverage)||['fallback','retained'].includes(s.delivery)))) {
    s.consecutiveSuccesses=0;s.consecutiveFailures=receipt.reportedFailures!==null&&receipt.reportedFailures!==undefined?Math.max(1,receipt.reportedFailures):s.consecutiveFailures+1;
    s.firstFailureAt=s.firstFailureAt??sourceAt??t;
    s.phase=s.retired?'retired':s.consecutiveFailures>=p.failureThreshold?'unavailable':'suspect';
    if(!s.incident||s.incident.state==='recovered'){const prior=s.incident,id='inc-'+receipt.eventId;s.incident={id,firstDetectedAt:t,state:'active',lastObservedAt:t,...(prior?{previousIncidentId:prior.id,lineageId:prior.lineageId||prior.id,recurrence:(prior.recurrence||0)+1}:{lineageId:id,recurrence:0})};}
    else s.incident={...s.incident,lastObservedAt:t,state:'active'};
  } else {
    s.consecutiveSuccesses=0;
    s.phase=s.incident?.state==='active'?(usableSuccess?'recovering':s.phase):'unknown';
  }
  return s;
}
export function projectLifecycle(state, moduleId, now, override={}, scheduleExpected=null) {
  const p=resolvePolicy(moduleId,override),s=state||initialState();
  const activity=s.activeSpans.some(id=>!s.activeSpanStarts?.[id]||now-s.activeSpanStarts[id]<120000);
  const abandoned=s.activeSpans.length>0&&!activity;
  if(!p.enabled)return {severity:'inactive',condition:'FEED-15',activity:false,phase:'disabled'};
  const {producer,age,expired,stale,missing,market}=clockEvidence(s,p,now);
  const overdue=(s.nextExpectedAt!==null&&now>s.nextExpectedAt+p.graceMs)||(scheduleExpected===true&&p.expectedIntervalMs!==null&&s.lastAttemptAt!==null&&now-s.lastAttemptAt>p.expectedIntervalMs+p.graceMs);
  const prolonged=s.firstFailureAt!==null&&s.consecutiveFailures>=p.failureThreshold&&now-s.firstFailureAt>=p.prolongedOutageAfterMs;
  const phase=s.retired?'retired':prolonged?'prolonged-outage':s.phase;
  const impact=p.importance;
  const make=(severity,condition)=>({severity,condition,activity,phase,ageMs:age,overdue,incident:s.incident,consecutiveFailures:s.consecutiveFailures,lastSuccessAt:s.lastSuccessAt,lastAttemptAt:s.lastAttemptAt,lastResultAt:s.lastResultAt,usable:s.usable,delivery:s.delivery,coverage:s.coverage,lastProducerAt:s.lastProducerAt,lastSourceObservedAt:s.lastSourceObservedAt,nextExpectedAt:s.nextExpectedAt,producerClockLabel:s.producerClockLabel??null,traceId:s.traceId||null,runId:s.runId||null});
  if(s.usable===false||expired) {
    const reason=s.reasonCodes[0];
    // Preserve failure domain; storage writes are not dead feeds. A failed
    // write is major even if the module is essential; unreadable user data
    // remains critical. Optional provider failure stays advisory.
    const storageWrite=reason==='STORE-03'||reason==='STORE-04';
    const severity=impact==='optional'?'degraded':storageWrite?'major':impact==='essential'?'critical':'major';
    return make(severity,expired?'FRESH-01':s.retired?'FEED-05':reason&&(/^(STORE|APP|PROC|DATA|FRESH)-/.test(reason)||impact!=='essential')?reason:impact==='essential'?'FEED-01':'FEED-12');
  }
  if(s.incident?.state==='active'||s.retired) {
    const reason=s.reasonCodes[0];
    if(s.retired)return make(impact==='optional'?'degraded':'major','FEED-05');
    if(s.usable===true&&s.coverage==='full'&&!expired)return make('degraded',reason||(missing?(producer===null?'FRESH-10':'FRESH-09'):stale?'FRESH-07':s.delivery==='fallback'?'REC-07':'REC-08'));
    if(s.usable===true&&s.delivery==='retained'&&!expired)return make('degraded',reason||'REC-06');
    return make(impact==='optional'?'degraded':'major',s.retired?'FEED-05':reason||'FEED-04');
  }
  if(overdue)return make('degraded','FRESH-04');
  if(s.reasonCodes.includes('FRESH-02'))return make(impact==='essential'?'major':'degraded','FRESH-02');
  const explicitFreshness=s.reasonCodes.find(code=>['FRESH-03','FRESH-04','FRESH-05','FRESH-06','FRESH-07'].includes(code));
  if(explicitFreshness)return make('degraded',explicitFreshness);
  if(stale)return make('degraded','FRESH-07');
  if(s.delivery==='fallback'||s.delivery==='retained'||s.coverage==='partial'||s.coverage==='none')return make('degraded',['partial','none'].includes(s.coverage)?'DATA-06':'REC-06');
  if(market&&market.severity!=='healthy')return make(market.severity,market.condition);
  if(s.usable===true&&missing)return make('unknown',market?.condition||(producer===null?'FRESH-10':'FRESH-09'));
  if(abandoned)return make('unknown','PROC-05');
  if(s.lastOutcome==='empty'&&s.coverage!=='full')return make('unknown','DATA-13');
  if((s.phase==='healthy'||s.delivery==='cache')&&s.usable===true) {
    return make(activity?'updating':'healthy',activity?'FRESH-12':s.lastOutcome==='empty'?'DATA-14':'FEED-16');
  }
  return make(activity?'updating':'unknown',activity?'FRESH-12':'FEED-14');
}
const priority={critical:7,major:6,degraded:5,unknown:4,updating:3,healthy:2,inactive:1};
export function resolvePageHealth(page, projections, dependencies=null) {
  const deps=dependencies||PAGE_DEPENDENCIES[page]||[];
  const optional=PAGE_OPTIONAL_DEPENDENCIES[page]||[];
  const rows=deps.map(id=>{
    const value=projections[id]||{severity:'unknown',condition:'FEED-14',activity:false};
    const severity=optional.includes(id)?({critical:'degraded',major:'degraded',unknown:'inactive'}[value.severity]||value.severity):value.severity;
    return {...value,moduleId:id,severity};
  });
  const primary=[...rows].sort((a,b)=>(priority[b.severity]||0)-(priority[a.severity]||0))[0];
  return {severity:primary?.severity||'inactive',condition:primary?.condition||null,activity:rows.some(x=>x.activity),issues:rows.filter(x=>['critical','major','degraded'].includes(x.severity)),dependencies:rows};
}
