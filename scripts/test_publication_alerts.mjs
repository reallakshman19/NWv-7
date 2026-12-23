import test from 'node:test';
import assert from 'node:assert/strict';
import {alerts,failureStreak,planAlert} from './publication_alerts.mjs';
const repo='example/project',workflow='pages-web-deploy.yml',BOT={login:'github-actions[bot]'};
const run=(minutesAgo,conclusion,extra={})=>({name:'Site',head_branch:'main',head_repository:{full_name:repo},event:'push',status:'completed',conclusion,
 updated_at:new Date(Date.parse('2026-12-23T00:00:00Z')-minutesAgo*60000).toISOString(),html_url:'https://example.invalid/'+minutesAgo,...extra});
const failed=[run(1,'failure'),run(2,'failure'),run(3,'timed_out')];

test('opens after three failures in a row, not after two',()=>{
 assert.equal(planAlert({workflow,repo,runs:[...failed.slice(0,2),run(9,'success')]}),null);
 const plan=planAlert({workflow,repo,runs:[run(9,'success'),...failed]});
 assert.equal(plan.action,'open');
 assert.match(plan.body,/website is not being updated[\s\S]*in a row: 3[\s\S]*Last success: 2026-12-22 23:51 UTC[\s\S]*example\.invalid\/1/);
});
test('skipped, cancelled, pull request and foreign runs neither count nor break the row',()=>{
 const noise=[run(0,'skipped'),run(0,'cancelled'),run(0,'success',{event:'pull_request'}),run(0,'success',{head_repository:{full_name:'other/project'}})];
 assert.equal(failureStreak([...noise,...failed],repo).failures.length,3);
});
test('stays quiet while an issue is open and closes it after a success',()=>{
 const open={number:7};
 assert.equal(planAlert({workflow,repo,open,runs:failed}),null);
 assert.deepEqual([planAlert({workflow,repo,open,runs:[run(0,'success'),...failed]})].map(p=>[p.action,p.number]),[['close',7]]);
 assert.equal(planAlert({workflow,repo,open,runs:[]}),null);
});
test('writes one issue, ignores copied markers, and one failing lookup does not stop the rest',async()=>{
 const sent=[],policy={producers:[{workflow:'a.yml'},{workflow:'b.yml'}]};
 const copied={number:3,body:'<!-- publication-alert:pages-web-deploy.yml -->',user:{login:'someone'}};
 const own={number:4,body:'<!-- publication-alert:b.yml -->',user:BOT};
 const request=async(url,{method,body})=>{
   if(method!=='GET'){sent.push([method,url.split(repo)[1],JSON.parse(body)]);return {ok:true,json:async()=>({})};}
   if(url.includes('/issues?'))return {ok:true,json:async()=>[copied,own]};
   if(url.includes('a.yml'))return {ok:false,status:502};
   return {ok:true,json:async()=>({workflow_runs:url.includes('b.yml')?[run(0,'success')]:failed})};
 };
 const rows=await alerts({repo,token:'t',apply:true,policy,request});
 assert.deepEqual(rows.map(r=>r.action),['open','failed','close']);
 assert.deepEqual(sent.map(s=>s.slice(0,2)),[['POST','/issues'],['POST','/issues/4/comments'],['PATCH','/issues/4']]);
 assert.deepEqual(sent[0][2].assignees,['example']);
 sent.length=0;await alerts({repo,token:'t',apply:false,policy,request});assert.equal(sent.length,0);
});
