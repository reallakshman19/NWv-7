import {describe,it,expect} from 'vitest';
import {healthSignature,routeHealthId,selectHealthView,observabilityHealth} from './healthView.js';
import {mainDisplayEnvelope} from './mainDisplayStatus.js';
describe('unified health view',()=>{
 it('keeps current route critical during recovery and unrelated pages independent',()=>{const p={pages:{main:{severity:'critical',condition:'FEED-01',activity:true,issues:[{moduleId:'sections',incident:{id:'i'}},{moduleId:'main',incident:{id:'i'}}]},weather:{severity:'healthy'}}};expect(selectHealthView(p,'main')).toMatchObject({severity:'critical',activity:true,count:1});expect(selectHealthView(p,'weather').severity).toBe('healthy');});
 it('does not give missing data a green icon',()=>{expect(healthSignature(null,'main','summary')).toBe('unknown|FEED-14|0|0');expect(routeHealthId('/following/private-topic')).toBe('following');expect(observabilityHealth({persistenceAvailable:false},null).condition).toBe('OBS-03');});
 it('normal snapshot does not show fallback and stale age overrides fresh',()=>{const now=Date.now();const env={source:'snapshot',ok:true,fallbackUsed:true,freshness:'fresh',data:{authority:{fallback:false,fetchedAt:now-13*3600000}}};expect(mainDisplayEnvelope(env,now)).toMatchObject({fallbackUsed:false,freshness:'stale'});expect(env.freshness).toBe('fresh');});
});

it('keeps live health independent of recording mode',()=>{
 const p={pages:{main:{severity:'critical',condition:'FEED-01',activity:false,issues:[{key:'fault'}]}}};
 expect(selectHealthView(p,'main','off')).toEqual(selectHealthView(p,'main','summary'));
 expect(selectHealthView(null,'main','off').severity).toBe('unknown');
});

it('does not conceal volatile history lost in a worker restart',()=>{expect(observabilityHealth({workerAvailable:true,sessionLost:4},{operations:[]})).toEqual({severity:'degraded',condition:'OBS-05'});});
