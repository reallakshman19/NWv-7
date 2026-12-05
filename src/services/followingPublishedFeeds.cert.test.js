import { describe, expect, it, vi } from 'vitest';
import { civicFollowingRows, fetchFollowingPublishedFeeds } from './followingPublishedFeeds.js';
import { projectFollowing, readFollowingCache, sameFollowingStory, writeFollowingCache } from './followingDesk.js';
import { claimFollowingNotices, planFollowingNotices } from './followingWatch.js';

const hour=3600000,now=Date.parse('2026-12-05T06:00Z');
const topic={id:'roads',name:'Muscat',query:'Muscat',options:{timeRange:'7d'}};
const title='Muscat road closure from Qurum to Al Bustan';
const amendmentTitle='Muscat road closure cancelled from Qurum to Al Bustan';
const url='https://publisher.example/road';
const notice={title,url,source:'Local Publisher',cityId:'muscat',publishedAt:now-hour,expiresAt:now+hour,id:'civic-muscat-road'};
const edit={...notice,title:amendmentTitle,description:'The closure at Qurum was cancelled.',updatedAt:now+hour,updateKind:'resolved',status:'resolved'};
const snap=(items,plannerUpdates=[],patch={})=>({schemaVersion:1,cityId:'muscat',city:'Muscat',fetchedAt:now,items,plannerUpdates,...patch});
function storage(){
 const data={};
 return {getItem:key=>data[key]||null,setItem:(key,value)=>{data[key]=value;}};
}

describe('Following: app-published local and Civic feeds',()=>{
 it('uses only the known app publications, skips unverified rows and resolves independently on partial outages',async()=>{
  const fetchLocal=vi.fn(async({profile,onlyCurrentPath})=>{
   expect(onlyCurrentPath).toBe(true);
   if(profile.key==='trichy')throw Error('unavailable');
   return {schemaVersion:2,sourceMode:profile.key==='chennai'?'runtime-json':'github-rss-prefetch',
    sourceAuthority:'Google News RSS, publisher identified per story',locationKey:profile.key,
    stories:[{title:'Muscat local hospital opens on Friday',url:'https://news.example/local-'+profile.key,
     source:'City Reporter',publishedAt:now-1000}]};
  });
  const loadCivic=vi.fn(async city=>city==='muscat'?{snapshot:snap([notice,{...notice,id:'civic-unknown-time',publishedAt:null}])}:null);
  const rows=await fetchFollowingPublishedFeeds({loadCivic,fetchLocal,now});
  expect(loadCivic.mock.calls.map(([city])=>city).sort()).toEqual(['chennai','muscat']);
  expect(fetchLocal.mock.calls.map(([r])=>r.profile.key).sort()).toEqual(['chennai','colombo','muscat','trichy']);
  expect(rows.filter(r=>r.followingFeed==='civic').map(r=>r.id)).toEqual([notice.id]);
  expect(rows.filter(r=>r.followingFeed==='city-local')).toHaveLength(2);
  expect(civicFollowingRows(snap([notice],[],{fetchedAt:now-48*hour}),now)).toEqual([]);
 });
 it('keeps a hung source within the watch budget and publishes successful independent feeds',async()=>{
  vi.useFakeTimers();
  try {
   let slowSignal;
   const fetchLocal=({profile,signal})=>{
    if(profile.key!=='trichy')return Promise.resolve(null);
    slowSignal=signal;
    return new Promise(()=>{});
   };
   const loadCivic=async city=>city==='muscat'?{snapshot:snap([notice])}:null;
   const load=fetchFollowingPublishedFeeds({fetchLocal,loadCivic,now});
   await vi.advanceTimersByTimeAsync(12001);
   expect(slowSignal.aborted).toBe(true);
   expect((await load).map(row=>row.id)).toEqual([notice.id]);
  } finally { vi.useRealTimers(); }
 });
 it('retains distinct Civic change versions on an unchanged URL, without duplicating the same edition across sources',()=>{
  const original=civicFollowingRows(snap([notice]),now)[0];
  const updated=civicFollowingRows(snap([edit],[edit],{fetchedAt:now+hour}),now+hour);
  expect(updated).toHaveLength(1);
  expect(updated[0].summary).toBe(edit.description);
  const mirror={...updated[0],followingFeed:undefined,civicRevision:undefined,id:'mirror'};
  const before=projectFollowing([topic],{publishedLocalCivic:[original],world:[{...original,id:'news'}]}, {},now);
  expect(before.updates).toHaveLength(1);
  const after=projectFollowing([topic],{publishedLocalCivic:[original,...updated],world:[mirror]}, {},now+hour);
  expect(after.updates).toHaveLength(2);
  expect(after.updates[0].civicRevision).toBe(edit.id+':'+edit.updatedAt);
  expect(after.updates[1].civicRevision).toBeUndefined();
  const saved=storage();
  writeFollowingCache(saved,{roads:{signature:JSON.stringify(['muscat','','',7*86400000,[]]),articles:after.topicNews.roads,checkedAt:now+hour}});
  const reopened=readFollowingCache(saved,[topic],now+hour);
  expect(reopened.roads.articles.map(x=>x.civicRevision||null)).toEqual([edit.id+':'+edit.updatedAt,null]);
  const book=planFollowingNotices({topics:{},seen:[]},[topic],before.updates,now,sameFollowingStory).book;
  const live=claimFollowingNotices(saved,book,[topic],after.updates,now+hour,sameFollowingStory);
  expect(live.fresh.map(x=>x.title)).toEqual([amendmentTitle]);
  expect(claimFollowingNotices(saved,book,[topic],after.updates,now+hour,sameFollowingStory).fresh).toEqual([]);
 });
 it('keeps genuinely newer versions separately in the cross-tab notice book even on the same link',()=>{
  const revisions=[edit,{...edit,title:'Muscat road reopened to traffic after works',updatedAt:now+2*hour,updateKind:'reinstated'}];
  const updates=projectFollowing([topic],{publishedLocalCivic:civicFollowingRows(snap([],revisions,{fetchedAt:now+2*hour}),now+2*hour)}, {},now+2*hour).updates;
  const book=planFollowingNotices({topics:{},seen:[]},[topic],[],now,sameFollowingStory).book;
  const store=storage();
  const first=claimFollowingNotices(store,book,[topic],updates,now+2*hour,sameFollowingStory);
  expect(first.fresh).toHaveLength(2);
  expect(first.book.seen).toHaveLength(2);
  const subsequent=claimFollowingNotices(store,book,[topic],updates,now+2*hour,sameFollowingStory);
  expect(subsequent.book.seen).toHaveLength(2);
  expect(subsequent.fresh).toEqual([]);
 });
 it('does not accept source generation time in place of story time or treat passive feeds as wider topic search',()=>{
  const matches=projectFollowing([topic],{publishedLocalCivic:[{...notice,publishedAt:null}],technology:[
   {...notice,followingFeed:'civic',civicRevision:'civic-fake:1796420000000',publishedAtSource:'fetch_time_fallback'},
  ]},{},now);
  expect(matches.updates).toEqual([]);
 });
});
