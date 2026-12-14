// Trusted producer validates content; relay binds that result to the pinned Git tree.
export const INSIGHT_READER_DIRECTORY='newsdata/insight_story_first/';
export const INSIGHT_RECOVERY_RECEIPT='recovery-closure.json';
const sha=/^[a-f0-9]{40}$/;
const filename=/^(?:manifest|(?:detail|candidates)-[a-f0-9]{64})\.json$/;
export function verifyInsightRecoveryReceipt(receipt,manifest,tree,pool=null){
 if(receipt?.version!==1||!Number.isFinite(receipt.referenceMs)||receipt.referenceMs<=0||
   manifest?.version!==1||receipt.referenceMs!==manifest.referenceMs||
   !Array.isArray(manifest.stories)||!manifest.stories.length||
   !receipt.files||Array.isArray(receipt.files)||typeof receipt.files!=='object'||
   !tree||tree.truncated||!Array.isArray(tree.tree))return false;
 const entries=Object.entries(receipt.files);
 if(!entries.length||!Object.hasOwn(receipt.files,'manifest.json'))return false;
 const files=new Map(tree.tree.filter(row=>row.type==='blob'&&row.path.startsWith(INSIGHT_READER_DIRECTORY)).map(row=>[row.path.slice(INSIGHT_READER_DIRECTORY.length),row]));
 for(const [name,identity] of entries){
  const actual=files.get(name);
  if(!filename.test(name)||!sha.test(identity?.blob||'')||!Number.isSafeInteger(identity.size)||identity.size<=0||
    actual?.sha!==identity.blob||actual.size!==identity.size)return false;
 }
 const expected=new Set(['manifest.json']), identities=new Map();
 const add=stories=>{
  for(const story of stories)for(const row of [story,...(story.alternateBriefings||[])]){
   if(typeof row?.id!=='string'||!/^detail-[a-f0-9]{64}\.json$/.test(row.detail||'')||
      (identities.has(row.detail)&&identities.get(row.detail)!==row.id))return false;
   identities.set(row.detail,row.id);expected.add(row.detail);
  }
  return true;
 };
 if(!add(manifest.stories))return false;
 if(manifest.candidatePool){
  const file=manifest.candidatePool.file;
  if(!/^candidates-[a-f0-9]{64}\.json$/.test(file||'')||pool?.version!==1||
     pool.referenceMs!==manifest.referenceMs||pool.preferenceFingerprint!==manifest.preferenceFingerprint||
     pool.rankingPolicyVersion!==manifest.rankingPolicyVersion||!Array.isArray(pool.stories)||
     pool.stories.length!==manifest.candidatePool.count||!add(pool.stories))return false;
  expected.add(file);
 }
 return entries.length===expected.size&&[...expected].every(name=>Object.hasOwn(receipt.files,name));
}
