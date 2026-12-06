import { getTravelLocationProfile } from './travelLocationProfile.js';
import { fetchTravelNewsPayload } from './travelNewsIngestion.js';
import { withTimeout } from '../utils/withTimeout.js';
import {beginOperation} from '../data/diagnosticsStore.js';

const LOCAL_PUBLICATIONS=['chennai','trichy','muscat','colombo'];
const CIVIC_PUBLICATIONS=['chennai','muscat'];
const CIVIC_HORIZON=7*86400000;
const PUBLISHED_FEED_BUDGET=12000;

export function civicFollowingRows(snapshot,now=Date.now()){
    if(!snapshot||!Number.isFinite(snapshot.fetchedAt)||snapshot.fetchedAt>now+300000||now-snapshot.fetchedAt>86400000)return [];
    const rows=new Map();
    const add=(notice,isUpdate)=>{
        if(!notice||notice.cityId!==snapshot.cityId||!/^civic-[a-z0-9-]{1,96}$/i.test(notice.id||'')||
          !notice.title||!notice.url||!notice.source)return;
        if(isUpdate&&(!Number.isFinite(notice.updatedAt)||notice.updatedAt<now-CIVIC_HORIZON||notice.updatedAt>now))return;
        if(!isUpdate&&(!Number.isFinite(notice.expiresAt)||notice.expiresAt<=now||
          ['resolved','postponed'].includes(notice.status)||!Number.isFinite(notice.publishedAt)))return;
        const publishedAt=isUpdate?notice.updatedAt:notice.publishedAt;
        if(publishedAt<=0||publishedAt>now)return;
        const revision=isUpdate?notice.id+':'+notice.updatedAt:null;
        const record={
            id:revision?'civic-update:'+revision:notice.id, title:notice.title,
            summary:notice.description||'',url:notice.url, source:notice.source, publishedAt,
            publishedAtSource:'verified-civic-publication',city:snapshot.city||notice.city||'',
            followingFeed:'civic',
            ...(revision ? { civicRevision:revision } : {}),
        };
        rows.set(revision||notice.id,record);
    };
    for(const row of (snapshot.items||[])){
        if(row.updateKind&&Number.isFinite(row.updatedAt))add(row,true);
        else add(row,false);
    }
    for(const row of (snapshot.plannerUpdates||[])){
        if(!rows.has(row.id+':'+row.updatedAt))add(row,true);
    }
    return [...rows.values()];
}

/** Only the app's existing public feeds are requested. No topic text is sent. */
export async function fetchFollowingPublishedFeeds({
    loadCivic, fetchLocal=fetchTravelNewsPayload, signal, now=Date.now(), force=false,
}={}){
    const finish=beginOperation({moduleId:'following',operation:'public-feed-refresh',stage:'acquisition'});
    const observations=new Map();
    const jobs=[
        ...LOCAL_PUBLICATIONS.map(city=>Promise.resolve().then(async()=>{
            signal?.throwIfAborted();
            const profile=getTravelLocationProfile({travelLocation:{city}});
            const timeout=new AbortController();
            const boundSignal=signal?AbortSignal.any([signal,timeout.signal]):timeout.signal;
            const payload=await withTimeout(fetchLocal({profile,signal:boundSignal,onlyCurrentPath:true}),
                PUBLISHED_FEED_BUDGET,{abortController:timeout});
            if(payload?.locationKey!==city||payload?.schemaVersion!==2||payload?.sourceMode!=='github-rss-prefetch'||
              payload?.sourceAuthority!=='Google News RSS, publisher identified per story'||!Array.isArray(payload.stories)){observations.set('local:'+city,{outcome:'unknown',usable:null});return [];}
            observations.set('local:'+city,{outcome:'success',usable:true,producerTimestamp:payload.generatedAt});
            return payload.stories.map(row=>({...row,followingFeed:'city-local'}));
        })),
        ...CIVIC_PUBLICATIONS.map(city=>Promise.resolve().then(async()=>{
            signal?.throwIfAborted();
            // The Civic loader is shared with other routes, so bound this
            // watcher without cancelling another reader's in-flight request.
            const result=await withTimeout(loadCivic(city,{force}),PUBLISHED_FEED_BUDGET);
            const valid=result?.snapshot&&Number.isFinite(result.snapshot.fetchedAt)&&result.snapshot.fetchedAt<=now+300000&&now-result.snapshot.fetchedAt<=86400000;
            observations.set('civic:'+city,{outcome:valid?(result.error?'partial':'success'):'unknown',usable:valid?true:null,producerTimestamp:result?.snapshot?.fetchedAt});
            return civicFollowingRows(result?.snapshot,now);
        })),
    ];
    const result=await Promise.allSettled(jobs);
    if(signal?.aborted){finish({outcome:'cancelled',reasonCodes:['APP-11']});return [];}
    const scopes=[...LOCAL_PUBLICATIONS.map(c=>'local:'+c),...CIVIC_PUBLICATIONS.map(c=>'civic:'+c)];
    let good=0,failed=0;
    result.forEach((row,i)=>{const data=row.status==='rejected'?{outcome:'failed',usable:false,reasonCodes:['FEED-09']}:observations.get(scopes[i])||{outcome:'unknown',usable:null};if(data.usable===true)good++;if(data.usable===false)failed++;const lane=beginOperation({moduleId:'following',operation:'public-feed',scopeId:scopes[i],stage:'acquisition',traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId});lane(data);});
    const rows=result.flatMap(r=>r.status==='fulfilled'?r.value:[]);
    finish({outcome:good===scopes.length?'success':good?'partial':failed===scopes.length?'failed':'unknown',usable:good?true:failed===scopes.length?false:null,coverage:good===scopes.length?'full':good?'partial':failed===scopes.length?'none':'unknown',metrics:{expectedCount:scopes.length,successfulCount:good,failedCount:failed,outputCount:rows.length}});
    return rows;
}
