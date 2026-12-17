// Producer runtime only. Shared CNIE resolver has no Vite, model or Insight dependency.
import {createHash} from 'node:crypto';
import {buildIndex} from '../insight-story-first/retrieval.mjs';
import {buildEntityIndex,createCachedHybridRetriever} from '../insight-story-first/hybrid-retrieval.mjs';
import {digest} from '../insight-story-first/incremental-cache.mjs';

// Historical embeddings may be reused only for identical source content.
// Missing or mismatched vectors disable only their own source channel. Other
// sources retain exact embeddings; never reuse a different model or revision.
export function projectSemanticIndex(semantic,records,editionKey,expectedModel){
 if(!semantic?.documents||!semantic.vectors||!semantic.model||!expectedModel)return null;
 const modelKey=m=>JSON.stringify(Object.entries(m).sort(([a],[b])=>a.localeCompare(b)));
 if(modelKey(semantic.model)!==modelKey(expectedModel))return null;
 const documents={};
 for(const r of records){
   const content=r.versions.at(-1).content;
   if(typeof content!=='string')continue;
   const hash=createHash('sha256').update(content).digest('hex');
   if(!semantic.vectors[hash])continue;
   documents[r.url]=hash;
 }
 return Object.keys(documents).length?{...semantic,ledgerIndex:editionKey,documents}:null;
}
export async function createSpecialistProvider({server,reports,referenceMs,policy,semantic,activeUrls,activeLimit,previous=null}){
 if(!Array.isArray(activeUrls)||!Number.isInteger(activeLimit)||activeLimit<1)throw Error('Explicit active specialist retrieval scope required');
 const records=reports.map(({url,...version})=>({url,versions:[version]}));
 const editionKey=digest(records.map(r=>[r.url,r.versions[0].content]));
 const lexical=buildIndex(records,previous?.lexical,policy);
 const entities=buildEntityIndex(records,previous?.entities,policy.relationshipVersion);
 const exactSemantic=projectSemanticIndex(semantic,records,editionKey,policy.semantic);
 const retrieve=createCachedHybridRetriever(lexical,entities,exactSemantic,records,policy,editionKey,previous?.retrieval,previous?.scores,{allowPartialSemantic:true,focusUrls:activeUrls,focusLimit:activeLimit});
 const {buildEvidenceGraph}=await server.ssrLoadModule('/scripts/insight-story-first/evidence-graph.mjs');
 const graph=buildEvidenceGraph(records,referenceMs,policy.historyHours,policy,previous?.claims,previous?.relationships);
 return {
  lookup:graph.lookup,prepared:graph.prepared,compare:graph.compare,
  query(id,{limit}){
   // createCachedHybridRetriever uses the configured production initial limit;
   // an explicit CNIE limit further bounds the returned candidate rows.
   const result=retrieve.query(id),global=result.rows.slice(0,limit),focused=result.focusedRows||[];
   const rows=[...new Map([...global,...focused].map(row=>[row.url,row])).values()];
   return {...graph.query(id,rows),retrieved:rows.length,globalRetrieved:global.length,focusedRetrieved:focused.length,discovery:rows,semanticAvailable:result.semanticAvailable,semanticCoverage:result.semanticCoverage};
  },
  snapshot:()=>({lexical,entities,retrieval:retrieve.snapshot(),scores:retrieve.scoreSnapshot(),claims:graph.cache,relationships:graph.relationshipCache()}),
  metrics:()=>({semanticIndexAvailable:Boolean(exactSemantic),semanticIndexCoverage:{projected:Object.keys(exactSemantic?.documents||{}).length,expected:records.length},graph:graph.metrics,retrieval:retrieve.metrics,semanticScores:retrieve.scoreMetrics,lexical:lexical.metrics,entities:entities.metrics})
 };
}
