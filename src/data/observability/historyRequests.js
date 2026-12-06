import {readRetention,writeRetention} from './retentionPolicy.js';
import {journalUsage} from './journal.js';
import {searchJournal} from './historyIndex.js';
import {readAggregates} from './historyAggregates.js';
import {archivePage,createArchiveManifest,createArchiveVerifier,encodeArchiveLines} from './archive.js';
// One on-demand request at a time. Archive review has bounded chunks and no
// database mutation. Do not retain large imported files or raw input strings.
export function createHistoryRequests({database,yieldTask=async()=>{}}){
 let verifier=null,busy=false;
 return async function request(action,args={}){
  if(busy)throw Error('HISTORY_BUSY');
  busy=true;
  try{
   switch(action){
    case 'retention-get':{const db=await database();return {policy:await readRetention(db),payloadBytes:await journalUsage(db)};}
    case 'retention-set':{const db=await database();return {policy:await writeRetention(db,args),payloadBytes:await journalUsage(db)};}
    case 'search':return await searchJournal(await database(),args);
    case 'aggregates':return await readAggregates(await database(),args);
    case 'archive-manifest':return await createArchiveManifest(await database());
    case 'archive-page':{
     const {records,...result}=await archivePage(await database(),args.manifest,args.cursor,{limit:args.limit,yieldTask});
     return {...result,text:encodeArchiveLines(records)};
    }
    case 'verify-start':verifier=createArchiveVerifier();return {started:true};
    case 'verify-chunk':{
     if(!verifier||!Array.isArray(args.lines)||args.lines.length>12)throw Error('INVALID_VERIFY_CHUNK');
     for(const line of args.lines){await verifier.push([line]);await yieldTask();}
     return {accepted:args.lines.length};
    }
    case 'verify-finish':{if(!verifier)throw Error('NO_VERIFIER');const result=verifier.finish();verifier=null;return result;}
    case 'verify-cancel':verifier=null;return {cancelled:true};
    default:throw Error('UNKNOWN_HISTORY_REQUEST');
   }
  }catch(error){if(action.startsWith('verify-'))verifier=null;throw error;}
  finally{busy=false;}
 };
}
