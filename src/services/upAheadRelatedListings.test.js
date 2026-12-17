import {describe,it,expect,vi} from 'vitest';
import {sanitizeUpAheadData} from './upAheadService.js';
import {upAheadRelatedListingIndex as related,safeUpAheadListingHref} from './upAheadRelatedListings.js';
const day='2026-12-19', nine='2026-12-19T09:00:00+05:30', start=Date.parse(nine);
const row=(n,changes={})=>({id:'pub'+n,category:'events',title:'Winter book circle',
 eventDateKey:day,eventStartAt:start,datePrecision:'time',city:'Chennai',venue:'Hall 2',
 organizerName:'Library Association',link:'https://source'+n+'.example/event',...changes});
const compare=(a,b)=>related([a,b]).get(a)??[];
describe('UpAhead browse-only event links',()=>{
 it('uses source-backed organizer, title, city, time and venue without rewriting either row',()=>{
  const a=row(1),b=row(2,{eventStartAt:nine});
  const before=structuredClone([a,b]);
  expect(compare(a,b)[0]).toMatchObject({listing:b,href:b.link,reason:'Same organizer, listed start time and venue'});
  expect([a,b]).toEqual(before);
 });
 it('can use an explicit official occurrence instead of text equality',()=>{
  const a=row(1,{title:'Book event',occurrenceId:'citylib:14',sourceAuthority:'official',organizerName:null}),
   b=row(2,{title:'Winter library event',occurrenceId:'citylib:14',organizerName:null});
  expect(compare(a,b)[0].reason).toBe('Same official occurrence, date and venue');
 });
 it('does not promote an unverified copied occurrence ID',()=>{
  expect(compare(row(1,{organizerName:null,occurrenceId:'raw:4'}),row(2,{organizerName:null,occurrenceId:'raw:4'}))).toEqual([]);
 });
 it('same title, venue and time without organizer evidence is not enough',()=>{
  expect(compare(row(1,{organizerName:null}),row(2,{organizerName:null}))).toEqual([]);
  expect(compare(row(1),row(2,{organizerName:'Different organizer'}))).toEqual([]);
 });
 it('does not mix city, venue, day, same-day time or conflicting IDs',()=>{
  for(const changes of [{city:'Muscat'},{venue:'Hall 3'},{eventStartAt:start+3600000},{eventDateKey:'2026-12-20'},
   {occurrenceId:'different'},{sessionId:'open studio'},{revisionOf:'other',eventStartAt:start+60000}]){
   expect(compare(row(1,{occurrenceId:'first',sourceAuthority:'official'}),row(2,changes))).toEqual([]);
  }
 });
 it('an official occurrence cannot bridge a reschedule',()=>{
  const a=row(1,{occurrenceId:'x',sourceAuthority:'official'});
  expect(compare(a,row(2,{occurrenceId:'x',eventDateKey:'2026-12-20',eventStartAt:start+86400000}))).toEqual([]);
 });
 it('a day-only match requires authoritative ID and cannot borrow a precise clock',()=>{
  const a=row(1,{datePrecision:'day'}),b=row(2,{datePrecision:'day'});
  expect(compare(a,b)).toEqual([]);
  expect(compare(a,row(2))).toEqual([]);
  expect(compare({...a,occurrenceId:'x',sourceAuthority:'official'},{...b,occurrenceId:'x'})).toHaveLength(1);
 });
 it('never guesses date/time from publication, duration or an unzoned clock',()=>{
  for(const changes of [{eventDateKey:null,publishedAt:start},{datePrecision:'range'},
   {eventStartAt:'2026-12-19T09:00:00'},{eventDateKey:'2026-02-30'},{eventStartAt:0}]){
   expect(compare(row(1),row(2,changes))).toEqual([]);
  }
 });
 it('ignores existing tentative reviews, invalid lifecycle and non-events',()=>{
  for(const changes of [{reviewGroupStatus:'POSSIBLE_DUPLICATE_UNCONFIRMED'},{status:'cancelled'},{status:'active',eventStatus:'postponed'},
   {displayEligible:false},{lifecycle:{isActionValid:false}},{suppressionReason:'source withdrawn'},{category:'civic'}]){
   expect(compare(row(1),row(2,changes))).toEqual([]);
  }
 });
 it('does not create a second link for the same URL with tracking',()=>{
  const a=row(1),b=row(2,{link:a.link+'?utm_source=example'});
  expect(compare(a,b)).toEqual([]);
 });
 it('never links through a third event or mutates listed order',()=>{
  const a=row(1,{occurrenceId:'x',sourceAuthority:'official'}),b=row(2),
   c=row(3,{occurrenceId:'y',sourceAuthority:'official'});
  const all=[c,b,a], graph=related(all);
  expect(graph.get(b).map(r=>r.listing)).toEqual([c,a]);
  expect(graph.get(a).map(r=>r.listing)).toEqual([b]);
  expect(all).toEqual([c,b,a]);
 });
 it('carries the explicitly supplied organizer from the snapshot into the existing event projection',()=>{
  const clock=vi.spyOn(Date,'now').mockReturnValue(start-60000);
  try{
   const a=row(1,{source:'City calendar',organizerName:null,organizer:'Library Association',expiryAt:start+86400000}),
    b=row(2,{source:'Other calendar',expiryAt:start+86400000});
   const data=sanitizeUpAheadData({schemaVersion:1,fetchedAt:Date.now(),items:[a,b].map(x=>({...x,url:x.link}))});
   const shown=data.sections.events;
   expect(shown).toHaveLength(2);
   expect(shown.map(r=>r.organizerName)).toEqual(['Library Association','Library Association']);
   expect(related(shown).size).toBe(2);
  }finally{clock.mockRestore();}
 });
 it('accepts public HTTPS only and never renders URL credentials',()=>{
  for(const url of ['javascript:alert(1)','https://x@site.example/','https://127.0.0.1/','https://service.internal/',
   'http://example.com/','https://example.com:4321/','file:///x']){
   expect(safeUpAheadListingHref(url)).toBeNull();
  }
 });
});
