import {createHash} from 'node:crypto';
import {INSIGHT_READER_DIRECTORY,INSIGHT_RECOVERY_RECEIPT,verifyInsightRecoveryReceipt} from '../../../src/services/insightRecoveryReceipt.js';
const gitBlob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const readBytes=async response=>Buffer.from(await response.arrayBuffer());
// Five requests at most: manifest, receipt, candidate pool, root tree, public tree.
export async function readInsightRecoveryClock({api,raw,commit}){
 const root='public/'+INSIGHT_READER_DIRECTORY;
 const [manifestResponse,receiptResponse]=await Promise.all([raw(root+'manifest.json'),raw(root+INSIGHT_RECOVERY_RECEIPT)]);
 if(manifestResponse.status===404)return {at:NaN,closure:'manifest_missing'};
 if(!manifestResponse.ok)throw Error('insight_manifest_transport_unavailable');
 const manifestBytes=await readBytes(manifestResponse);
 let manifest,receipt,pool=null,poolBytes=null;
 try{manifest=JSON.parse(manifestBytes.toString('utf8'));}catch{return {at:NaN,closure:'invalid_manifest'};}
 if(receiptResponse.status===404){
  // Migration: a legacy clock is not closure evidence. Keep the separate
  // observed timestamp for recovery timing; never label the closure verified.
  return {at:manifest?.version===1&&Number.isFinite(manifest.referenceMs)&&manifest.referenceMs>0?manifest.referenceMs:NaN,closure:'legacy_unverified'};
 }
 if(!receiptResponse.ok)throw Error('insight_closure_transport_unavailable');
 try{receipt=await receiptResponse.json();}catch{return {at:NaN,closure:'invalid_receipt'};}
 if(manifest.candidatePool){
  const file=manifest.candidatePool.file;
  if(!/^candidates-[a-f0-9]{64}\.json$/.test(file||''))return {at:NaN,closure:'invalid_candidate_path'};
  const response=await raw(root+file);
  if(response.status===404)return {at:NaN,closure:'candidate_missing'};
  if(!response.ok)throw Error('insight_candidate_transport_unavailable');
  poolBytes=await readBytes(response);
  try{pool=JSON.parse(poolBytes.toString('utf8'));}catch{return {at:NaN,closure:'invalid_candidate_json'};}
 }
 const rootTree=await api('/git/trees/'+commit.commit.tree.sha);
 const publicTree=rootTree?.tree?.find(x=>x.path==='public'&&x.type==='tree');
 if(!publicTree||rootTree.truncated)throw Error('insight_public_tree_unavailable');
 const tree=await api('/git/trees/'+publicTree.sha+'?recursive=1');
 if(tree.truncated)throw Error('insight_public_tree_truncated');
 const matches=(name,bytes)=>receipt?.files?.[name]?.blob===gitBlob(bytes)&&receipt.files[name].size===bytes.length;
 const valid=matches('manifest.json',manifestBytes)&&(!poolBytes||matches(manifest.candidatePool.file,poolBytes))&&verifyInsightRecoveryReceipt(receipt,manifest,tree,pool);
 return {at:valid?receipt.referenceMs:NaN,closure:valid?'producer_verified_git_bound':'invalid_or_mismatched',files:Object.keys(receipt?.files||{}).length};
}
