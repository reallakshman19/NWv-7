import test from 'node:test';
import assert from 'node:assert/strict';
import {impactWindows,occurrences,merge} from './core.mjs';
const city={id:'muscat',name:'Muscat',country:'OM',timezone:'Asia/Muscat',aliases:['Muscat','Qurum','Al Bustan','Ruwi','Barka','Al Ghubra'],corridors:[]};
const now=Date.parse('2026-12-04T15:00:00Z');
test('preceding route narrative and section heading do not pollute first closure segment',()=>{
 const text='The riders pass Ruwi and Barka before returning to the hotel.Outbound routeAccording to the municipality, Qurum to Al Bustan closes from 7 am to 10.30 am. The Ruwi route closes from 11 am to 6 pm.';
 const windows=impactWindows(text,['2026-12-05'],city.timezone,city.aliases);
 assert.deepEqual(windows[0].areas,['Qurum','Al Bustan']);
 assert.deepEqual(windows[1].areas,['Ruwi']);
});
test('merged report preserves the source of its richer schedule',()=>{
 const event={id:'race',city:'Muscat',title:'Coastal triathlon',eventStartAt:now+86400000,eventEndAt:now+2*86400000};
 const a=occurrences({title:'Coastal triathlon road closures in Muscat December 5',url:'https://example.org/first',source:'Schedule publisher',publishedAt:now-3600000,body:'Qurum road closes from 7 am to 10 am.'},city,now,[event]);
 const b=occurrences({title:'Traffic restrictions for Coastal triathlon in Muscat',url:'https://example.org/second',source:'Latest headline',publishedAt:now},city,now,[event]);
 const [r]=merge(a,b,now);assert.equal(r.scheduleSource.source,'Schedule publisher');assert.equal(r.impactWindows[0].precision,'time');
});
