// A deploy run that will publish nothing must never replace a waiting one that will.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const flat=text=>text.replace(/\s+/g,' ').trim();
function deploy(file,job){
 const yaml=readFileSync(new URL('../.github/workflows/'+file,import.meta.url),'utf8');
 const folded=(from,key)=>{
   const block=yaml.slice(yaml.indexOf(from)).match(new RegExp('\\n( +)'+key+': >-\\n((?:\\1 +.*\\n)+)'));
   assert.ok(block,file+': '+key+' of '+from.trim());
   return flat(block[2]);
 };
 const condition=folded('\n  '+job+':\n','if'),group=folded('\nconcurrency:\n','group');
 // GitHub's operators used here mean the same in JavaScript for these values.
 const evaluate=expression=>new Function('github','contains','fromJSON','format','return '+expression);
 const run=(expression,github)=>evaluate(expression)(
   {...github,event:{workflow_run:{head_repository:{},...github.event?.workflow_run}}},
   (list,item)=>list.includes(item),JSON.parse,(text,value)=>text.replace('{0}',value));
 return {condition,group,yaml,
   works:github=>Boolean(run(condition,github)),
   queue:github=>run(group.replace(/^\$\{\{|\}\}$/g,''),github)};
}
const MAIN={ref:'refs/heads/main',repository:'example/project',run_id:'1'};
const after=(name,event,extra={})=>({...MAIN,event_name:'workflow_run',event:{workflow_run:{
 name,event,conclusion:'success',head_branch:'main',head_repository:{full_name:'example/project'},...extra}}});
const PUBLISHES=[
 {...MAIN,event_name:'workflow_dispatch'},
 after('Breaking Refresh','schedule'),after('UpAhead Refresh','workflow_dispatch'),
 after('Insight Refresh','push'),after('Insight Refresh','workflow_run'),
 after('Sections Snapshot Recovery','workflow_run'),
];
const IDLE=[
 after('Sections Snapshot Recovery','workflow_run',{conclusion:'skipped'}),
 after('Insight Refresh','workflow_run',{conclusion:'skipped'}),
 after('Weather Refresh','schedule',{conclusion:'failure'}),
 after('Weather Refresh','schedule',{conclusion:'cancelled'}),
 after('UpAhead Refresh','pull_request'),
 after('Weather Refresh','schedule',{head_repository:{full_name:'someone/fork'}}),
 {...MAIN,event_name:'workflow_dispatch',ref:'refs/heads/topic'},
];

for(const [file,job] of [['pages-web-deploy.yml','build'],['deploy.yml','refresh']]){
 const wf=deploy(file,job);
 test(file+': the queue uses exactly the condition that decides whether the run works',()=>{
   assert.ok(wf.group.startsWith('${{ ( '+wf.condition+' ) && '),wf.group);
   assert.match(wf.yaml,/\n  cancel-in-progress: false\n/);
 });
 test(file+': runs that publish share one queue',()=>{
   for(const github of PUBLISHES)assert.ok(wf.works(github),JSON.stringify(github));
   assert.equal(new Set(PUBLISHES.map((github,i)=>wf.queue({...github,run_id:String(i)}))).size,1);
 });
 test(file+': a run that does nothing never enters that queue, nor another idle run\'s',()=>{
   const queue=wf.queue(PUBLISHES[0]);
   for(const github of IDLE){
     assert.ok(!wf.works(github),JSON.stringify(github));
     assert.notEqual(wf.queue(github),queue);
     assert.notEqual(wf.queue(github),wf.queue({...github,run_id:'2'}));
   }
 });
}
test('pages-web-deploy.yml: merges and the regular check wait with data updates; pull requests stay apart',()=>{
 const wf=deploy('pages-web-deploy.yml','build'),queue=wf.queue(PUBLISHES[0]);
 assert.equal(queue,'pages-web-refs/heads/main');
 for(const event_name of ['push','schedule'])assert.equal(wf.queue({...MAIN,event_name}),queue);
 assert.equal(wf.queue({...MAIN,event_name:'pull_request',ref:'refs/pull/7/merge'}),'pages-web-refs/pull/7/merge');
});
