// Owner-run, local-only intake producer. Watches an explicitly supplied folder
// of reports already downloaded through authorized channels. No network fetch,
// no publication, no user credentials; receipt manifests contain no price rows.
import fs from 'node:fs/promises';
import path from 'node:path';
import {decodeBhavcopyFile} from '../src/market/features/eod/bhavcopyZip.js';
import {parseEodSession,intakeDecision,receiptOf} from '../src/market/features/eod/eodSession.js';
const args=process.argv.slice(2),get=name=>args[args.indexOf(name)+1];
if(!args.includes('--input')||!args.includes('--manifest'))throw new Error('Usage: node scripts/market_eod_local_producer.mjs --input <download folder> --manifest <private receipt.json> [--interval-min <positive minutes>]');
const input=path.resolve(get('--input')),manifest=path.resolve(get('--manifest')),interval=args.includes('--interval-min')?Number(get('--interval-min')):null;
if(interval!==null&&(!Number.isFinite(interval)||interval<=0))throw new Error('Specify positive watch interval in minutes');
const recognized=/^BhavCopy_(NSE|BSE)_CM_0_0_0_(\d{8})_F_0000\.csv(?:\.zip)?$/i;
async function run(){
 let previous={version:1,receipts:[]};
 try{previous=JSON.parse(await fs.readFile(manifest,'utf8'));if(previous.version!==1||!Array.isArray(previous.receipts))throw new Error('Unrecognized existing manifest');}
 catch(e){if(e.code!=='ENOENT')throw e;}
 const receipts=new Map(previous.receipts.map(r=>[r.id,r])),out=[],files=await fs.readdir(input,{withFileTypes:true});
 for(const entry of files.sort((a,b)=>a.name.localeCompare(b.name))){
   const match=recognized.exec(entry.name);if(!entry.isFile()||!match)continue;
   try{
     const p=path.join(input,entry.name),stat=await fs.stat(p);if(stat.size>16*1024*1024)throw new Error('Oversized report');
     const file=new File([await fs.readFile(p)],entry.name),session=parseEodSession(await decodeBhavcopyFile(file),{venue:match[1].toUpperCase()});
     const decision=intakeDecision(receipts.get(session.id),session);
     if(decision.state==='SAVED')receipts.set(session.id,receiptOf(session));
     out.push({file:entry.name,state:decision.state,date:session.date,digest:session.digest});
   }catch(e){out.push({file:entry.name,state:'RETAINED',error:e.message});}
 }
 const result={version:1,lastScanAt:new Date().toISOString(),receipts:[...receipts.values()].sort((a,b)=>a.id.localeCompare(b.id)),attempts:out};
 const temporary=manifest+'.'+process.pid+'.tmp';
 await fs.mkdir(path.dirname(manifest),{recursive:true});
 await fs.writeFile(temporary,JSON.stringify(result,null,2),{mode:0o600});await fs.rename(temporary,manifest);
 console.log(JSON.stringify({scan:result.lastScanAt,retained:result.receipts.length,saved:out.filter(v=>v.state==='SAVED').length,
   identical:out.filter(v=>v.state==='IDENTICAL').length,conflicting:out.filter(v=>['CONFLICT','RETAINED'].includes(v.state)).length}));
}
do{await run();if(interval===null)break;await new Promise(resolve=>setTimeout(resolve,interval*60000));}while(true);
