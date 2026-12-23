import test from 'node:test';
import assert from 'node:assert/strict';
import {publishRecovered} from './publish_recovered_data.mjs';
const since='2026-12-23T05:53:20Z',run=(status,conclusion=null,created_at='2026-12-23T05:53:40Z')=>({status,conclusion,created_at});
function setup(turns){
 let now=0,turn=0;const sent=[];
 return {sent,options:{repo:'example/project',token:'t',since,workflows:Object.keys(turns),waitMs:60000,pollMs:15000,clock:()=>now,
   sleep:async ms=>{now+=ms;turn++;},request:async(url,{method})=>{
     if(method==='POST'){sent.push(url);return {ok:true};}
     const rows=turns[url.match(/workflows\/([^/]+)\/runs/)[1]],row=rows[Math.min(turn,rows.length-1)];
     return row==='down'?{ok:false,status:502}:{ok:true,json:async()=>({workflow_runs:row?[row]:[]})};
   }}};
}
test('deploys once, after the last started collector has finished',async()=>{
 const {sent,options}=setup({'a.yml':[null,run('completed','success')],'b.yml':['down',run('in_progress'),run('completed','success')]});
 assert.deepEqual(await publishRecovered(options),{delivered:['a.yml','b.yml'],unfinished:[],deployed:true});
 assert.equal(sent.length,1);assert.match(sent[0],/pages-web-deploy\.yml\/dispatches$/);
});
test('no deploy when nothing was delivered, and an earlier run does not count',async()=>{
 const {sent,options}=setup({'a.yml':[run('completed','failure')],'b.yml':[run('completed','success','2026-12-23T04:00:00Z')]});
 assert.deepEqual(await publishRecovered(options),{delivered:[],unfinished:['b.yml'],deployed:false});
 assert.equal(sent.length,0);
});
test('stops waiting at the limit and still publishes what arrived',async()=>{
 const {sent,options}=setup({'a.yml':[run('completed','success')],'slow.yml':[run('in_progress')]});
 assert.deepEqual(await publishRecovered(options),{delivered:['a.yml'],unfinished:['slow.yml'],deployed:true});
 assert.equal(sent.length,1);
});
