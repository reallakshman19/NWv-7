import {admitAmfiNavFile,listAmfiNavReceipts,lookupAmfiNav,removeAmfiNavReport,recoverAmfiNavOriginal,removeAmfiNavOriginal} from '../nav/amfiNavArchive.js';
import {decodeBhavcopyFile} from './bhavcopyZip.js';
import {verifyManifestSession} from './eodManifest.js';
import {parseEodSession} from './eodSession.js';
import {commitSession,listSessions,querySeries,deleteSession,observedListings,historyIndexStatus,maintainHistoryIndex,lookupExactEodMark} from './eodStore.js';

self.onmessage=async({data})=>{
  try{
    let result;
    if(data.kind==='ingest'){
      result=[];
      for(const file of data.files){
        try{const session=parseEodSession(await decodeBhavcopyFile(file),{venue:data.venue});if(data.manifest)verifyManifestSession(session,data.manifest);result.push(await commitSession(session));}
        catch(error){result.push({state:'RETAINED',fileName:file.name,error:error.message});}
        self.postMessage({progress:result.length,total:data.files.length});
      }
    }else if(data.kind==='amfi-ingest')result=await admitAmfiNavFile(data.file,data.today,data.source,data.retainOriginal===true);
    else if(data.kind==='amfi-list')result=await listAmfiNavReceipts();
    else if(data.kind==='amfi-query')result=await lookupAmfiNav(data.code,data.date,data.source);
    else if(data.kind==='amfi-original')result=await recoverAmfiNavOriginal(data.digest);
    else if(data.kind==='amfi-forget-original')result=await removeAmfiNavOriginal(data.digest);
    else if(data.kind==='amfi-delete')result=await removeAmfiNavReport(data.digest);
    else if(data.kind==='list'){result=await listSessions();void maintainHistoryIndex();}
    else if(data.kind==='index-status')result=await historyIndexStatus();
    else if(data.kind==='index-retry'){void maintainHistoryIndex({retry:true});result=await historyIndexStatus();}
    else if(data.kind==='observed')result=await observedListings(data.venue);
    else if(data.kind==='query')result=await querySeries(data.key);
    else if(data.kind==='exact-mark')result=await lookupExactEodMark(data.key,data.date,data.listing);
    else if(data.kind==='delete'){await deleteSession(data.id);result=await listSessions();}
    else throw new Error('Unknown local EOD operation');
    self.postMessage({ok:true,result});
  }catch(error){self.postMessage({ok:false,error:error.message});}
};
