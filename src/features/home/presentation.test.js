import {expect,it} from 'vitest';
import {storyPhotoCandidates,confidentMediaRelation} from './relatedStoryMedia.js';
import {availableStoryImages,rememberImageFailure} from './storyImageResource.js';
import {articleImageCandidates,presentArticle,publisherExcerpt,splitPublisherExcerpt,uncroppedPublisherImage} from './articlePresentation.js';
import {timelineCategories,filterTimelineBuckets} from './timeline/timelinePresentation.js';
import {saveEdition,readEditions,persistEditions} from './newspaper/editionArchive.js';
const now=1700000000000;
const a={key:'a',title:'<b>Chennai updates</b>',summary:'<p>Reported developments</p>',link:'https://example.com/a',imageUrl:'https://example.com/image.jpg',section:'chennai',publishedAt:now};
it('keeps text and publication metadata when images are disabled',()=>{
 const item=presentArticle(a,false);expect(item.title).toBe('Chennai updates');expect(item.summary).toContain('Reported developments');expect(item.imageUrl).toBe('');expect(item.link).toBe(a.link);
 expect(presentArticle({...a,link:'javascript:alert(1)',imageUrl:'javascript:alert(1)'}).link).toBe('');
 expect(presentArticle({...a,publishedAt:null}).time).toBe('Publication time unknown');
 const signed='https://www.example.com/asset/amp?token=Z&sig=B&a=2';expect(presentArticle({...a,imageUrl:signed}).imageUrl).toBe(signed);
});
it('filters timeline by any event member category without reordering events',()=>{
 const event={key:'a',newest:a,allReports:[a,{...a,key:'b',section:'world'}]},other={key:'c',newest:{...a,section:'business'},allReports:[{...a,section:'business'}]};
 const buckets=[{key:'today',events:[event,other]}];
 expect(timelineCategories(buckets)).toEqual([['business',1],['chennai',1],['world',1]]);
 expect(filterTimelineBuckets(buckets,'world')[0].events).toEqual([event]);
 expect(filterTimelineBuckets(buckets,'all')).toBe(buckets);
});
it('preserves editorial summary and image in a saved edition',()=>{
 let value;const storage={getItem:()=>value,setItem:(_,v)=>{value=v;}};
 const edition={headlines:[a],leads:[],briefs:[],enableImages:true};
 expect(persistEditions(storage,saveEdition([],edition,7,now))).toBe(true);
 const restored=readEditions(storage,7,now)[0].edition.headlines[0];expect(restored.summary).toBe(a.summary);expect(restored.imageUrl).toBe(a.imageUrl);
});

it('keeps meaningful publisher excerpts instead of headline repetition or photo captions',()=>{
 const summary='The publisher reports a detailed development and provides its underlying context. '.repeat(9);
 expect(presentArticle({...a,summary},true,1000).summary.length).toBeGreaterThan(500);
 expect(publisherExcerpt({...a,summary:a.title})).toBe('');
 expect(publisherExcerpt({...a,summary:'File image of the minister'})).toBe('');
});

it('keeps ordered same-report image alternatives and temporarily avoids a failed URL',()=>{
 const row={...a,imageUrl:'https://example.com/first.jpg?sig=A',imageAlternatives:['javascript:alert(1)','https://example.com/second.jpg','https://example.com/first.jpg?sig=A']};
 expect(articleImageCandidates(row)).toEqual([row.imageUrl,'https://example.com/second.jpg']);
 rememberImageFailure(row.imageUrl,now);
 expect(availableStoryImages(row,now+1)).toEqual(['https://example.com/second.jpg']);
 expect(availableStoryImages(row,now+120001)).toEqual([row.imageUrl,'https://example.com/second.jpg']);
 expect(articleImageCandidates(presentArticle(row,false))).toEqual([]);
 const saved=saveEdition([],{headlines:[row],leads:[],briefs:[]},7,now)[0].edition.headlines[0];
 expect(saved.imageAlternatives).toEqual(['https://example.com/second.jpg']);
});

it('splits the publisher text at a readable boundary without duplicating the lead',()=>{
 const text='The report provides an extensive update on the affected region and its residents. Officials explained the next steps in detail. Further information follows.';
 const {intro,rest}=splitPublisherExcerpt(text,100);
 expect(intro).toBe('The report provides an extensive update on the affected region and its residents.');expect(intro+' '+rest).toBe(text);
});

it('recovers only a recognized unsigned same-asset crop, never an access token or unrelated image',()=>{
 const raw='https://c.ndtvimg.com/2026-12/story.jpg',crop=raw+'?im=FeatureCrop,algorithm=dnn,width=1280,height=720';
 expect(uncroppedPublisherImage(crop)).toBe(raw);expect(articleImageCandidates({imageUrl:crop})).toEqual([crop,raw]);
 expect(uncroppedPublisherImage(crop+'&sig=abc')).toBe('');expect(uncroppedPublisherImage(crop.replace('c.ndtvimg.com','example.com'))).toBe('');
 expect(articleImageCandidates(presentArticle({...a,image:raw,thumbnail:{url:raw}},false))).toEqual([]);
});

it('saves the displayed partial edition and retains its status until a complete replacement is saved',()=>{
 const current={headlines:[a],leads:[],briefs:[],partial:true};
 const partial=saveEdition([],current,7,now,'daily');
 expect(partial[0].edition.partial).toBe(true);expect(partial[0].edition.headlines[0].key).toBe('a');
 const complete=saveEdition(partial,{...current,partial:false,leads:[{...a,key:'b'}]},7,now+1000,'daily');
 expect(complete).toHaveLength(1);expect(complete[0].edition.partial).toBe(false);expect(complete[0].edition.leads).toHaveLength(1);
});

it('orders observed image responses before rejected variants without losing unknown alternatives',()=>{
 const row={imageUrl:'https://example.com/a.jpg',imageAlternatives:['https://example.com/b.jpg','https://example.com/c.jpg'],imageObservations:[{url:'https://example.com/a.jpg',state:'non_image',checkedAt:Date.now()-1000},{url:'https://example.com/b.jpg',state:'image_response',checkedAt:Date.now()-1000}]};
 expect(articleImageCandidates(row)).toEqual([row.imageAlternatives[0],row.imageAlternatives[1],row.imageUrl]);
});
it('uses only confidently matched event photos with the alternate report attribution',()=>{
 const main={...a,title:'Major railway expansion announced in Chennai',source:'Publisher A',eventId:'e1'};
 const other={...main,key:'b',link:'https://example.com/b',source:'Publisher B',imageUrl:'https://example.com/b.jpg'};
 const unrelated={...other,key:'c',eventId:'e2',imageUrl:'https://example.com/c.jpg'};
 expect(confidentMediaRelation(main,other)).toBe(true);
 expect(confidentMediaRelation(main,unrelated)).toBe(false);
 expect(storyPhotoCandidates(main,[other,unrelated])).toEqual([{url:main.imageUrl,source:main.source,link:main.link,related:false},{url:other.imageUrl,source:other.source,link:other.link,related:true}]);
 expect(storyPhotoCandidates(main,[{...other,publishedAt:null}])).toHaveLength(1);
});

it('prefers attributed related coverage over a recently rejected primary image and expires old observations',()=>{
 const main={...a,source:'Publisher A',eventId:'e1',imageObservations:[{url:a.imageUrl,state:'non_image',checkedAt:Date.now()-1000}]};
 const other={...main,key:'b',link:'https://example.com/b',source:'Publisher B',imageUrl:'https://example.com/b.jpg',imageObservations:[]};
 expect(storyPhotoCandidates(main,[other])[0].related).toBe(true);
 main.imageObservations[0].checkedAt=Date.now()-1800001;
 expect(storyPhotoCandidates(main,[other])[0].related).toBe(false);
});

it('defers observed restricted URLs without erasing them and continues with unknown renditions',()=>{
 const time=1700000000000;
 const row={...a,imageAlternatives:['https://example.com/alternate.jpg'],imageObservations:[{url:a.imageUrl,state:'restricted',checkedAt:time-1000}]};
 expect(storyPhotoCandidates(row,[],time).map(x=>x.url)).toEqual(row.imageAlternatives);
 expect(articleImageCandidates(row,time)).toContain(a.imageUrl);
 expect(storyPhotoCandidates({...row,imageAlternatives:[]},[],time)).toEqual([]);
 expect(storyPhotoCandidates(row,[],time+1800000).map(x=>x.url)).toEqual([a.imageUrl,...row.imageAlternatives]);
});
it('does not spend a related-photo attempt on a restricted URL when an alternate is available',()=>{
 const time=1700000000000;
 const main={...a,eventId:'e',imageUrl:null};
 const other={...a,key:'related',source:'Publisher B',link:'https://example.com/related',eventId:'e',imageAlternatives:['https://example.com/alternate.jpg'],imageObservations:[{url:a.imageUrl,state:'restricted',checkedAt:time-1000}]};
 expect(storyPhotoCandidates(main,[other],time)).toEqual([{url:other.imageAlternatives[0],source:other.source,link:other.link,related:true}]);
});

import {subscribeImageAvailability,imageAvailabilitySnapshot,nextImageRetry,rememberImageSuccess} from './storyImageResource.js';
import {nextPhotoObservationRetry} from './relatedStoryMedia.js';
it('shares browser delivery state only with interested cards and recovers at expiration',()=>{
 const url='https://example.com/shared-media.jpg',other='https://example.com/other-media.jpg';
 let interested=0,unrelated=0;
 const stop=subscribeImageAvailability([url],()=>interested++),stopOther=subscribeImageAvailability([other],()=>unrelated++);
 rememberImageFailure(url,now);
 expect(interested).toBe(1);expect(unrelated).toBe(0);
 expect(imageAvailabilitySnapshot([url])).toBe(String(now+120000));
 expect(nextImageRetry([url],now)).toBe(now+120000);
 expect(nextImageRetry([url],now+120001)).toBeNull();
 rememberImageSuccess(url);expect(interested).toBe(2);
 stop();stopOther();rememberImageFailure(url,now);expect(interested).toBe(2);
});
it('schedules collector retry only for actual related photo candidates',()=>{
 const row={...a,source:'BBC',imageObservations:[{url:a.imageUrl,state:'restricted',checkedAt:now}]};
 expect(nextPhotoObservationRetry(row,[],now+1)).toBe(now+1800000);
 expect(nextPhotoObservationRetry(row,[],now+1800001)).toBeNull();
 expect(nextPhotoObservationRetry({...row,imageUrl:null},[],now+1)).toBeNull();
});
