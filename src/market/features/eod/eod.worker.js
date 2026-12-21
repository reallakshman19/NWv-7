import {admitAmfiNavFile,listAmfiNavReceipts,lookupAmfiNav,removeAmfiNavReport,recoverAmfiNavOriginal,removeAmfiNavOriginal,
  setNavGeneration,snapshotNavArchive,verifyNavArchive,stageNavArchive} from '../nav/amfiNavArchive.js';
import {decodeBhavcopyFile} from './bhavcopyZip.js';
import {verifyManifestSession} from './eodManifest.js';
import {parseEodSession} from './eodSession.js';
import {commitSession,listSessions,querySeries,deleteSession,observedListings,historyIndexStatus,maintainHistoryIndex,lookupExactEodMark,resolveSessionRevision,
  setEodGeneration,snapshotEodArchive,verifyEodArchive,stageEodArchive} from './eodStore.js';

self.onmessage=async({data})=>{
  try{
    setEodGeneration(data.generation);setNavGeneration(data.generation);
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
    else if(data.kind==='amfi-query')result=await lookupAmfiNav(data.code,data.date,data.source,data.reportDigest,data.requireOriginalAdmission);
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
    else if(data.kind==='resolve-revision')result=await resolveSessionRevision(data);
    else if(data.kind==='archive-status'){
      const [eod,nav]=await Promise.all([listSessions(),listAmfiNavReceipts()]);result={eod,nav};
    }
    else if(data.kind==='archive-snapshot'){
      const [eod,nav]=await Promise.all([snapshotEodArchive(),snapshotNavArchive(data.includeOriginals===true)]);
      await Promise.all([verifyEodArchive(eod,data.today),verifyNavArchive(nav,data.today)]);
      result={eod,nav};
    }
    else if(data.kind==='archive-verify'){
      await Promise.all([verifyEodArchive(data.archive?.eod,data.today),verifyNavArchive(data.archive?.nav,data.today)]);
      result=true;
    }
    else if(data.kind==='archive-stage'){
      // This worker returns only after both database transactions settle.
      const outcome=await Promise.allSettled([stageEodArchive(data.archive.eod,data.today,data.generation),stageNavArchive(data.archive.nav,data.today,data.generation)]);
      const failed=outcome.find(action=>action.status==='rejected');
      if(failed)throw failed.reason;
      result=true;
    }
    else throw new Error('Unknown local EOD operation');
    self.postMessage({ok:true,result});
  }catch(error){self.postMessage({ok:false,error:error.message});}
};
