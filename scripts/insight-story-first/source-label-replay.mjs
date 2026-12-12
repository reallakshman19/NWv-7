// Historical contributor labels, not new independent ground truth.
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createServer} from 'vite';
const [root,out]=process.argv.slice(2);
if(!root||!out)throw Error('Original source directory and evidence directory required');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const labels=await read('benchmarks/insight/ins-r01-source-labels.json'),policy=await read('config/insight_story_first.json');
const snapshots=await Promise.all((await readdir(root)).filter(n=>/^insight_20.*\.json$/.test(n)).map(n=>read(join(root,n))));
const clock=Math.max(...snapshots.map(s=>s.fetchedAt));
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null},appType:'custom',logLevel:'error'});
const rows=[],inventory=[];
try{
 const {reconcileLedger,canonicalReportUrl}=await server.ssrLoadModule('/scripts/insight-story-first/ledger.mjs');
 const {buildEvidenceGraph}=await server.ssrLoadModule('/scripts/insight-story-first/evidence-graph.mjs');
 const source=new Map(snapshots.flatMap(s=>s.stories.map(row=>[row.id,row])));
 const ledger=reconcileLedger(snapshots,[],clock,policy.historyHours);
 const graph=buildEvidenceGraph(ledger.records,clock,policy.historyHours,policy);
 const baseline=buildEvidenceGraph(ledger.records,clock,policy.historyHours,policy,null,null,{clauseAlignment:false,episodeAssociation:false});
 const {compareEpisodeNucleus}=await import('./episode-nucleus.mjs');
 const {compareClauseAlignment}=await import('./issue-clause-alignment.mjs');
 const {hasConflictingEventIdentity}=await server.ssrLoadModule('/src/insight/src/cluster/eventOccurrenceIdentity.ts');
 const queries=new Map();
 for(const label of [...labels.pairs,...labels.additionalPairs]){
  const a=source.get(label.a),b=source.get(label.b);
  if(!a||!b){rows.push({...label,predicted:'source-unavailable'});continue;}
  const left=graph.lookup(canonicalReportUrl(a.url)),right=graph.lookup(canonicalReportUrl(b.url));
  if(!left||!right){rows.push({...label,predicted:'source-ineligible',leftUrl:a.url,rightUrl:b.url});continue;}
  const l=queries.get(left)||new Set();l.add(right);queries.set(left,l);
  rows.push({...label,left,right,leftUrl:a.url,rightUrl:b.url,leftTitle:a.title,rightTitle:b.title,leftPublishedAt:a.publishedAt,rightPublishedAt:b.publishedAt});
 }
 const edges=new Map();
 for(const [left,peers] of queries)for(const edge of graph.query(left,[...peers].map(url=>({url}))).edges)edges.set(left+'\n'+graph.lookup(edge.rightUrl),edge);
 for(const row of rows)if(row.left){
  const edge=edges.get(row.left+'\n'+row.right);
  row.predicted=row.left===row.right?'same-report':edge?.type||'uncertain';row.basis=edge?.basis||null;
  const prior=baseline.query(row.left,[{url:row.right}]).edges.find(e=>baseline.lookup(e.rightUrl)===row.right);
  row.baselinePrediction=row.left===row.right?'same-report':prior?.type||'uncertain';
  const a=graph.prepared.get(row.left),b=graph.prepared.get(row.right);
  row.episodePrediction=row.left===row.right?'same-report':compareEpisodeNucleus(a,b,graph.episodeIndex,hasConflictingEventIdentity(a.row,b.row))?.type||'uncertain';
  row.leftSourceText=a.row.title+'\n'+(a.row.summary||'');row.rightSourceText=b.row.title+'\n'+(b.row.summary||'');
  row.clausePrediction=row.left===row.right?'same-report':compareClauseAlignment(a,b,graph.clauseIndex,hasConflictingEventIdentity(a.row,b.row))?.type||'uncertain';
 }
 const perDay=new Map();
 for(const value of graph.prepared.values()){
  const day=new Date(value.row.publishedAt).toISOString().slice(0,10);
  const claims=[...value.row.editorialEvidence.titleClaims,...value.row.editorialEvidence.excerptClaims];
  for(const c of claims){const list=perDay.get(day)||[];list.push({day,url:value.row.url,publishedAt:value.row.publishedAt,scope:c.scope,actor:c.actor,object:c.object,predicate:c.predicate,state:c.state,modality:c.modality,polarity:c.polarity});perDay.set(day,list);}
 }
 const groups=[...perDay.values()];for(let i=0;inventory.length<300&&groups.some(g=>i<g.length);i++)for(const list of groups)if(list[i]&&inventory.length<300)inventory.push(list[i]);
}finally{await server.close();}
const counts={};for(const row of rows){const k=row.expectedRelation+' => '+row.predicted;counts[k]=(counts[k]||0)+1;}
const comparison={};for(const method of ['baselinePrediction','clausePrediction','episodePrediction','predicted']){const counts={};for(const row of rows){const k=row.expectedRelation+' => '+(row[method]||'not-run');counts[k]=(counts[k]||0)+1;}comparison[method]=counts;}
const report={comparison,method:'original contributor labels; distinct occurrence is not equivalent to distinct story, no independent precision/recall claim',labelled:rows.length,counts,rows,claimInventoryCount:inventory.length,claimInventory:inventory,claimLabels:'not independently labelled'};
await mkdir(out,{recursive:true});await writeFile(join(out,'source-label-replay.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({labelled:rows.length,counts,claimInventoryCount:inventory.length,comparison}));
