import {INSIGHT_READER_DIRECTORY,INSIGHT_RECOVERY_RECEIPT,verifyInsightRecoveryReceipt} from '../../../src/services/insightRecoveryReceipt.js';
// Four requests at most: manifest, receipt, root tree, public tree.
export async function readInsightRecoveryClock({api,raw,commit}){
 const root='public/'+INSIGHT_READER_DIRECTORY;
 const [manifestResponse,receiptResponse]=await Promise.all([raw(root+'manifest.json'),raw(root+INSIGHT_RECOVERY_RECEIPT)]);
 if(manifestResponse.status===404||receiptResponse.status===404)return {at:NaN,closure:'missing'};
 if(!manifestResponse.ok||!receiptResponse.ok)throw Error('insight_closure_transport_unavailable');
 let manifest,receipt;
 try{[manifest,receipt]=await Promise.all([manifestResponse.json(),receiptResponse.json()]);}catch{return {at:NaN,closure:'invalid_json'};}
 const rootTree=await api('/git/trees/'+commit.commit.tree.sha);
 const publicTree=rootTree?.tree?.find(x=>x.path==='public'&&x.type==='tree');
 if(!publicTree||rootTree.truncated)throw Error('insight_public_tree_unavailable');
 const tree=await api('/git/trees/'+publicTree.sha+'?recursive=1');
 if(tree.truncated)throw Error('insight_public_tree_truncated');
 const valid=verifyInsightRecoveryReceipt(receipt,manifest,tree);
 return {at:valid?receipt.referenceMs:NaN,closure:valid?'producer_verified_git_bound':'invalid_or_mismatched',files:Object.keys(receipt?.files||{}).length};
}
