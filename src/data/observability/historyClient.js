import {requestDiagnosticHistory} from './runtime.js';
export const searchDiagnosticHistory=(filters,options)=>requestDiagnosticHistory('search',filters,options);
export const queryDiagnosticAggregates=(filters,options)=>requestDiagnosticHistory('aggregates',filters,options);
export const getIncidentTimeline=(id,filters={},options)=>searchDiagnosticHistory({...filters,dimension:'incident',value:id},options);
// Caller can provide a WritableStream writer or equivalent sink to avoid
// assembling a large Blob. Default Blob export is explicitly bounded.
export async function exportDiagnosticArchive({write,signal,onProgress=()=>{},maxBytes=120*1024*1024}={}){
 const manifest=await requestDiagnosticHistory('archive-manifest',{},{signal});
 const chunks=[];let bytes=0,summary=null,cursor=null,pages=0;
 const append=async text=>{signal?.throwIfAborted();bytes+=new Blob([text]).size;if(bytes>maxBytes)throw Error('ARCHIVE_SIZE_LIMIT');if(write)await write(text);else chunks.push(text);};
 await append(JSON.stringify(manifest)+'\n');
 do{
  signal?.throwIfAborted();
  const page=await requestDiagnosticHistory('archive-page',{manifest,cursor:cursor??undefined},{signal});
  await append(page.text);cursor=page.next;summary=page.summary;pages++;onProgress({bytes,pages,summary});
 }while(cursor);
 return {blob:write?null:new Blob(chunks,{type:'application/x-ndjson'}),bytes,summary,manifest};
}
// Read a local archive incrementally; imported records are never executed,
// merged into live data, or trusted as current health.
export async function verifyDiagnosticArchive(file,{signal,onProgress=()=>{},restore=false}={}){
 if(!file?.stream)throw Error('INVALID_ARCHIVE');
 const reader=file.stream().pipeThrough(new TextDecoderStream()).getReader();
 let carry='',batch=[],lines=0,started=false;
 const flush=async()=>{if(batch.length){await requestDiagnosticHistory('verify-chunk',{lines:batch},{signal});lines+=batch.length;batch=[];onProgress({lines});}};
 try{
  await requestDiagnosticHistory('verify-start',{restore},{signal});started=true;
  while(true){
   signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;
   carry+=value;let offset=0,index;
   while((index=carry.indexOf('\n',offset))>=0){const line=carry.slice(offset,index);if(line.length>4*1024*1024)throw Error('ARCHIVE_LINE_LIMIT');batch.push(line);offset=index+1;if(batch.length>=4)await flush();}
   carry=carry.slice(offset);if(carry.length>4*1024*1024)throw Error('ARCHIVE_LINE_LIMIT');
  }
  if(carry.trim())batch.push(carry);
  await flush();const result=await requestDiagnosticHistory('verify-finish',{},{signal});started=false;return result;
 }finally{if(started)await requestDiagnosticHistory('verify-cancel').catch(()=>{});await reader.cancel().catch(()=>{});reader.releaseLock();}
}
