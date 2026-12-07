import {startRecovery,stageRecoveredSegment,finishRecovery,cancelRecovery,recoveredHistory} from './archiveRecovery.js';
import {readRetention,writeRetention} from './retentionPolicy.js';
import {journalUsage} from './journal.js';
import {searchJournal} from './historyIndex.js';
import {readAggregates} from './historyAggregates.js';
import {archivePage,createArchiveManifest,createArchiveVerifier,encodeArchiveLines} from './archive.js';
// One on-demand request at a time. Archive review has bounded chunks and no
// database mutation. Do not retain large imported files or raw input strings.
export function createHistoryRequests({database,runUnit=async fn=>fn(),yieldTask=async()=>{}}){
 let verifier=null,busy=false,recoveryId=null;
 async function cancel(){if(recoveryId){const id=recoveryId;recoveryId=null;await cancelRecovery(await database(),id);}verifier=null;}
 return async function request(action,args={},signal){
  if(busy)throw Error('HISTORY_BUSY');
  busy=true;
  const unit=fn=>runUnit(fn,{priority:'interactive',signal});
  try{
   signal?.throwIfAborted();
   switch(action){
    case 'retention-get':return await unit(async()=>{const db=await database();return {policy:await readRetention(db),payloadBytes:await journalUsage(db)};});
    case 'retention-set':return await unit(async()=>{const db=await database();return {policy:await writeRetention(db,args),payloadBytes:await journalUsage(db)};});
    case 'search':return await unit(async()=>searchJournal(await database(),args,signal));
    case 'aggregates':return await unit(async()=>readAggregates(await database(),args,signal));
    case 'archive-manifest':return await unit(async()=>createArchiveManifest(await database()));
    case 'archive-page':{
     // Preserve the public page contract; each record is an independent idle
     // unit with its own cursor. No lock remains held while awaiting a grant.
     let cursor=args.cursor,result=null;const records=[],max=Math.max(1,Math.min(12,Math.floor(Number(args.limit)||12)));
     do{
       const page=await unit(async()=>archivePage(await database(),args.manifest,cursor,{limit:1,yieldTask}));
       records.push(...page.records);cursor=page.next;result=page;
     }while(cursor&&records.length<max);
     const text=await unit(()=>encodeArchiveLines(records));
     const {records:_ignored,...rest}=result;return {...rest,text};
    }
    case 'recovered-history':return await unit(async()=>recoveredHistory(await database(),args));
    case 'verify-start':return await unit(async()=>{await cancel();if(args.restore){const db=await database();recoveryId=await startRecovery(db);const id=recoveryId;verifier=createArchiveVerifier({onSegment:(segment,integrity)=>stageRecoveredSegment(db,id,segment,integrity)});}else verifier=createArchiveVerifier();return {started:true};});
    case 'verify-chunk':{
     if(!verifier||!Array.isArray(args.lines)||args.lines.length>12)throw Error('INVALID_VERIFY_CHUNK');
     for(const line of args.lines){await unit(()=>verifier.push([line]));await yieldTask();}
     return {accepted:args.lines.length};
    }
    case 'verify-finish':return await unit(async()=>{if(!verifier)throw Error('NO_VERIFIER');const result=verifier.finish();verifier=null;if(recoveryId){const id=recoveryId;const restored=await finishRecovery(await database(),id,result);recoveryId=null;return {...result,recovery:restored};}return result;});
    case 'verify-cancel':await runUnit(cancel,{priority:'interactive'});return {cancelled:true};
    default:throw Error('UNKNOWN_HISTORY_REQUEST');
   }
  }catch(error){if(action.startsWith('verify-')){verifier=null;const id=recoveryId;recoveryId=null;if(id)void runUnit(async()=>cancelRecovery(await database(),id),{priority:'interactive'}).catch(()=>{});}throw error;}
  finally{busy=false;}
 };
}
