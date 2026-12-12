// The original dated Sections records are acquisition evidence, not ranks.
// Preserve publisher clocks, text, provenance and nested evidence rows.
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
export function sectionSourceSnapshot(snapshot){
 if(!Number.isFinite(snapshot?.fetchedAt)||!snapshot?.contentHash||!snapshot.sections)return null;
 const stories=Object.values(snapshot.sections).flatMap(items=>Array.isArray(items)?items:[]).flatMap(row=>[row,...(Array.isArray(row.newsEvidenceRows)?row.newsEvidenceRows:[]),...(Array.isArray(row.topFeedEvidenceRows)?row.topFeedEvidenceRows:[])]).map(row=>({...row,title:row.title||row.headline,url:row.url||row.canonicalUrl,publishedAt:typeof row.publishedAt==='number'?row.publishedAt:Date.parse(row.publishedAt)}));
 return {fetchedAt:snapshot.fetchedAt,stories,sourceSnapshotHash:snapshot.contentHash};
}
export async function archivedSectionSources(directory,referenceMs,historyHours){
 const snapshots=[],warnings=[],seen=new Set(),cutoff=referenceMs-historyHours*3600000;
 if(!directory)return {snapshots,warnings};
 try{
  for(const file of (await readdir(directory)).sort()){
   if(!/^sections_20\d{2}-\d{2}-\d{2}(?:[-T][\da-f-]+)?\.json$/.test(file))continue;
   try{
    const s=sectionSourceSnapshot(JSON.parse(await readFile(join(directory,file),'utf8')));
    if(!s||s.fetchedAt<cutoff||s.fetchedAt>referenceMs)continue;
    const key=JSON.stringify([s.fetchedAt,s.sourceSnapshotHash]);
    if(seen.has(key))continue;
    seen.add(key);snapshots.push(s);
   }catch(e){warnings.push({file,message:e.message});}
  }
 }catch(e){warnings.push({file:directory,message:e.message});}
 return {snapshots,warnings};
}
