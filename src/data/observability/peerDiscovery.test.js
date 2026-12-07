import {describe,it,expect} from 'vitest';
import {createPeerActivity} from './peerActivity.js';
import {createDispatch} from './dispatch.js';
describe('initial peer discovery is a bounded diagnostic-only hold',()=>{
 it('retains routine receipts before a delayed active peer response and after discovery',()=>{
  let now=1000,receive,serial=0;const timers=new Map(),states=[],messages=[];
  const schedule=(fn,ms)=>{timers.set(++serial,{fn,at:now+ms});return serial;},cancel=id=>timers.delete(id);
  function advance(to){for(;;){const next=[...timers].filter(([,t])=>t.at<=to).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();}now=to;}
  const win={setTimeout:schedule,clearTimeout:cancel};
  const w={postMessage:m=>messages.push(m),terminate:()=>{}};
  const d=createDispatch({clock:()=>now,schedule,cancel,createWorker:()=>w,idleHost:{win}});
  const peer=createPeerActivity({channel:{postMessage:()=>{},addEventListener:(_,fn)=>{receive=fn;},removeEventListener:()=>{},close:()=>{}},clock:()=>now,schedule,cancel,id:'local',discoveryMs:250,onChange:s=>{states.push(s);d.setWorkload({mode:'idle',...s,cpuAvailable:!s.peerDiscovering&&!s.peerBusy&&!s.peerNetwork,networkAvailable:!s.peerDiscovering&&!s.peerBusy&&!s.peerNetwork});}});
  d.submit({sequence:1,outcome:'success'});d.flush();expect(d.status().queued).toBe(1);
  advance(1100);receive({data:{id:'peer',type:'state',sequence:1,sentAt:now,busy:false,network:true}});
  advance(1300);d.flush();expect(d.status()).toMatchObject({queued:1,peerNetwork:true,peerDiscovering:false,cpuAvailable:false});expect(messages.filter(m=>m.type==='append')).toHaveLength(0);
  receive({data:{id:'peer',type:'state',sequence:2,sentAt:now,busy:false,network:false}});d.flush();
  expect(messages.filter(m=>m.type==='append')).toHaveLength(1);expect(d.status().queued).toBe(0);peer.close();d.close();
 });
 it('does not wait indefinitely when no peers respond',()=>{
  let now=1000,callback;const states=[];const p=createPeerActivity({channel:{postMessage:()=>{},addEventListener:()=>{},removeEventListener:()=>{},close:()=>{}},clock:()=>now,schedule:fn=>{callback=fn;return 1;},cancel:()=>{},onChange:s=>states.push(s)});
  expect(p.combined().peerDiscovering).toBe(true);now+=250;callback();expect(states.at(-1)).toMatchObject({peerDiscovering:false,peerBusy:false,peerNetwork:false});p.close();
 });
});
