// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {makeSegment} from './journal.js';
import {createArchiveVerifier,encodeArchiveLines} from './archive.js';
const event={sessionId:'s',sequence:1,eventId:'e',moduleId:'main',outcome:'success'};
async function sample(){const segment=await makeSegment([event],null,1000);const manifest={type:'manifest',format:'newsweather-observability-jsonl',version:1,heads:[{sessionId:'s',ordinal:1,hash:segment.hash}]};return [manifest,{type:'segment',segment},{type:'session-end',sessionId:'s',ordinal:1}];}
describe('portable journal archive',()=>{
 it('independently verifies hash chain, not export flags',async()=>{const rows=await sample();const v=createArchiveVerifier();await v.push(encodeArchiveLines(rows).trimEnd().split('\n'));expect(v.finish()).toMatchObject({complete:true,verified:1});});
 it('detects edited content',async()=>{const rows=await sample();rows[1].segment.events[0]={...event,outcome:'failed'};const v=createArchiveVerifier();await v.push(rows.map(x=>JSON.stringify(x)));expect(v.finish().complete).toBe(false);});
 it('does not equate intentional pruning with complete evidence',async()=>{const rows=await sample();const s=rows[1].segment;rows[1]={type:'retention',anchor:{sessionId:'s',ordinal:1,hash:s.hash,previousHash:null}};const v=createArchiveVerifier();await v.push(rows.map(x=>JSON.stringify(x)));expect(v.finish()).toMatchObject({complete:false,pruned:1,structurallyComplete:true});});
});

it('restoration callback receives only original hash-verified segments',async()=>{const rows=await sample(),received=[];const v=createArchiveVerifier({onSegment:(s,integrity)=>received.push({s,integrity})});await v.push(rows.map(x=>JSON.stringify(x)));expect(received).toHaveLength(1);expect(received[0].integrity).toBe('linked');const modified=await sample();modified[1].segment.events[0].outcome='failed';const v2=createArchiveVerifier({onSegment:s=>received.push(s)});await v2.push(modified.map(x=>JSON.stringify(x)));expect(received).toHaveLength(1);});
