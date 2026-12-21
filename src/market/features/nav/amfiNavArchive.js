// Owner-selected AMFI NAVAll / permitted MFapi files. No request, feed, redistribution or
// automatic acquisition. A scheme/date retains its actual observation, not the import date.
import {canonicalFundCode} from '../../contracts/instrumentIdentity.js';
import {validDay} from '../history/historyQuality.js';
import {sha256Bytes} from '../eod/eodIntegrity.js';
import {sameOriginalBytes,verifiedOriginalCopy} from './navOriginalIntegrity.js';
import {parseMfapiHistoryFile,MFAPI_HISTORY_LOCAL,AMFI_NAVALL_LOCAL} from './mfapiHistoryFile.js';
import {NAV_DB,scopedDatabase} from '../../contracts/marketWorkspaceState.js';
const sourceTypes=[AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL];
const MAX=16*1024*1024;
let generation=null;
export function setNavGeneration(value){generation=value??null;}
const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const isValidIsin=v=>/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(v);
function sourceDate(value){
  const m=/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(value);
  const day=m?m[3]+'-'+String(months.indexOf(m[2].toUpperCase())+1).padStart(2,'0')+'-'+m[1].padStart(2,'0'):value;
  return validDay(day)?day:null;
}
export function parseAmfiNavFile(text,today){
  if(!validDay(today))throw new Error('A valid valuation-day cutoff is required');
  const [header,...lines]=text.replace(/^\uFEFF/,'').split(/\r?\n/);
  const h=header.split(';').map(x=>x.trim().toLowerCase());
  const columns=['scheme code','scheme name','net asset value','date'];
  const payout=h.findIndex(v=>v.includes('isin')&&v.includes('growth')),reinvest=h.findIndex(v=>v.includes('isin')&&v.includes('reinvestment'));
  if(h[0]!=='scheme code'||columns.some(c=>!h.includes(c))||payout<0||reinvest<0||new Set(h).size!==h.length)throw new Error('Expected AMFI NAVAll semicolon header including NAV, date and ISIN columns');
  const col=c=>h.indexOf(c);
  const found=new Map();let rejected=0,duplicates=0,received=0;
  for(let i=0;i<lines.length;i++){
    if(!lines[i].includes(';'))continue; // AMC/category headings are not observations
    received++;
    const row=lines[i].split(';').map(v=>v.trim());
    const code=canonicalFundCode(row[col('scheme code')]),date=sourceDate(row[col('date')]??'');
    const navText=row[col('net asset value')],nav=Number(navText),name=row[col('scheme name')];
    const absentIsin=v=>!v||['-','NA','N/A'].includes(v.toUpperCase());
    const primaryIsin=absentIsin(row[payout])?null:row[payout],reinvestmentIsin=absentIsin(row[reinvest])?null:row[reinvest];
    const rawIsins=[primaryIsin,reinvestmentIsin].filter(Boolean);
    if(!code||!date||date>today||!name||!/^\d+(?:\.\d+)?$/.test(navText??'')||!Number.isFinite(nav)||nav<=0||rawIsins.some(v=>!isValidIsin(v))){rejected++;continue;}
    const id=code+'|'+date,record={id,key:'FUND:'+code,code,date,nav,navText,name,isins:[...new Set(rawIsins)].sort(),sourceRow:i+2,
      primaryIsin,reinvestmentIsin};
    const prior=found.get(id);
    if(prior){
      if(prior.navText!==record.navText||prior.primaryIsin!==primaryIsin||prior.reinvestmentIsin!==reinvestmentIsin||prior.name!==record.name)throw new Error('Conflicting AMFI observation '+id);
      duplicates++;continue;
    }
    found.set(id,record);
  }
  if(!found.size)throw new Error('No eligible positive dated NAV observations');
  return {rows:[...found.values()],received,rejected,duplicates,dates:[...new Set([...found.values()].map(r=>r.date))].sort()};
}
const request=q=>new Promise((resolve,reject)=>{q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
function open(scope){return new Promise((resolve,reject)=>{
  const q=indexedDB.open(scopedDatabase(NAV_DB,scope),2);let abandoned=false;
  q.onblocked=()=>{abandoned=true;reject(new Error('Local NAV database upgrade waiting for an older Market tab. Close it and refresh local receipts; reports remain unchanged.'));};
  q.onupgradeneeded=()=>{
    if(abandoned){q.transaction.abort();return;}
    if(!q.result.objectStoreNames.contains('reports')){const reports=q.result.createObjectStore('reports',{keyPath:'digest'});reports.createIndex('date','dates',{multiEntry:true});}
    if(!q.result.objectStoreNames.contains('receipts'))q.result.createObjectStore('receipts',{keyPath:'digest'});
    if(!q.result.objectStoreNames.contains('originals'))q.result.createObjectStore('originals',{keyPath:'digest'});
  };
  q.onsuccess=()=>{const db=q.result;db.onversionchange=()=>db.close();if(abandoned){db.close();return;}resolve(db);};q.onerror=()=>reject(q.error);
});}
async function dbOperation(mode,op,scope=generation,options){
  const db=await open(scope);
  try{const tx=db.transaction(['reports','receipts','originals'],mode,options),done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??new Error('NAV transaction aborted'));tx.onerror=()=>reject(tx.error);});
    done.catch(()=>{});try{const result=await op(tx.objectStore('reports'),tx.objectStore('receipts'),tx.objectStore('originals'));await done;return result;}catch(error){try{tx.abort();}catch{/* already completed */}await done.catch(()=>{});throw error;}
  }finally{db.close();}
}
const contentBytes=rows=>new TextEncoder().encode(JSON.stringify(rows));
const receiptOf=report=>{const copy={...report};delete copy.rows;return copy;};
const parseReport=(text,today,source)=>source===MFAPI_HISTORY_LOCAL?parseMfapiHistoryFile(text,today):parseAmfiNavFile(text,today);

async function verifyNavReport(r,receipt){
  if(!r||!receipt||!sourceTypes.includes(r.source)||!(/^[a-f0-9]{64}$/).test(r.digest)||r.bytes<1||r.bytes>MAX||
    !Number.isSafeInteger(r.bytes)||!Array.isArray(r.rows)||r.rows.length!==r.accepted||
    !Array.isArray(r.dates)||JSON.stringify([...new Set(r.rows.map(row=>row.date))].sort())!==JSON.stringify(r.dates)||
    r.rows.some(row=>!canonicalFundCode(row.code)||!validDay(row.date)||row.id!==row.code+'|'+row.date||row.key!=='FUND:'+row.code||
      !Number.isFinite(row.nav)||row.nav<=0||Number(row.navText)!==row.nav||!Array.isArray(row.isins)||row.isins.some(i=>!isValidIsin(i)))||
    JSON.stringify(receiptOf(r))!==JSON.stringify(receipt)||await sha256Bytes(contentBytes(r.rows))!==receipt.canonicalSha256)
    throw new Error('Local NAV report integrity failed; reimport authorized original');
}
export async function admitAmfiNavFile(file,today,source=AMFI_NAVALL_LOCAL,retainOriginal=false){
  if(!sourceTypes.includes(source))throw new Error('Choose an explicit local NAV source');
  if(!file||file.size<1||file.size>MAX)throw new Error('Choose a nonempty local source file ≤16 MiB');
  const bytes=new Uint8Array(await file.arrayBuffer()),digest=await sha256Bytes(bytes);
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const parsed=parseReport(text,today,source);
  const report={...parsed,digest,canonicalSha256:await sha256Bytes(contentBytes(parsed.rows)),accepted:parsed.rows.length,
    bytes:bytes.length,fileName:file.name,importedAt:new Date().toISOString(),currency:'INR',source};
  return dbOperation('readwrite',async (store,receipts,originals)=>{
    const [prior,oldReceipt,oldOriginal]=await Promise.all([request(store.get(digest)),request(receipts.get(digest)),retainOriginal?request(originals.get(digest)):request(originals.getKey(digest))]);
    const originalRepaired=retainOriginal&&(!oldOriginal||oldOriginal.source!==source||!sameOriginalBytes(oldOriginal.content,bytes));
    if(originalRepaired)originals.put({digest,source,content:bytes});
    const identical=prior&&!oldReceipt?.backupOnly&&oldReceipt?.source===source&&prior.source===source&&oldReceipt?.bytes===bytes.byteLength&&prior.bytes===bytes.byteLength&&
      oldReceipt?.accepted===report.accepted&&prior.accepted===report.accepted&&oldReceipt?.canonicalSha256===report.canonicalSha256&&prior.canonicalSha256===report.canonicalSha256&&
      JSON.stringify(receiptOf(prior))===JSON.stringify(oldReceipt)&&JSON.stringify(prior.rows)===JSON.stringify(report.rows);
    if(identical)return {state:originalRepaired?'REVERIFIED':'IDENTICAL',receipt:receiptOf(prior)};
    store.put(report);receipts.put(receiptOf(report));return {state:prior?'REVERIFIED':'SAVED',receipt:receiptOf(report)};
  });
}
export async function listAmfiNavReceipts(){
  const receipts=await dbOperation('readonly',async (_store,receipts,originals)=>{
    const all=await request(receipts.getAll());
    return Promise.all(all.map(async r=>({...r,originalRetained:!!(await request(originals.getKey(r.digest)))})));
  });
  return receipts.sort((a,b)=>b.importedAt.localeCompare(a.importedAt));
}
export async function lookupAmfiNav(code,date,source=AMFI_NAVALL_LOCAL,reportDigest=null,requireOriginalAdmission=false){
  if(!sourceTypes.includes(source))throw new Error('Choose an explicit local NAV source');
  if(!canonicalFundCode(code)||!validDay(date))throw new Error('Choose exact AMFI scheme code and valuation date');
  const reports=await dbOperation('readonly',async (store,receipts)=>{
    const rows=await request(store.index('date').getAll(date));
    return Promise.all(rows.filter(r=>r.source===source).map(async r=>({r,receipt:await request(receipts.get(r.digest))})));
  }),matches=[];
  for(const {r,receipt} of reports){
    await verifyNavReport(r,receipt);
    const row=r.rows.find(x=>x.code===String(code)&&x.date===date);
    if(row)matches.push({row,receipt});
  }
  if(!matches.length)throw new Error('No locally admitted NAV for this exact scheme/date and selected source');
  const first=matches[0];
  if(matches.some(({row})=>row.navText!==first.row.navText||JSON.stringify(row.isins)!==JSON.stringify(first.row.isins)||
      (row.primaryIsin??null)!==(first.row.primaryIsin??null)||(row.reinvestmentIsin??null)!==(first.row.reinvestmentIsin??null)))
    throw new Error('Conflicting NAV or identity in retained reports; no automatic mark');
  const selected=reportDigest?matches.find(m=>m.receipt.digest===reportDigest):
    requireOriginalAdmission?matches.find(m=>!m.receipt.backupOnly):first;
  if(!selected)throw new Error('Saved NAV receipt is unavailable in the local archive');
  if(requireOriginalAdmission&&selected.receipt.backupOnly)throw new Error('Reimport the authorized NAV original to qualify this restored receipt');
  return selected;
}
export async function recoverAmfiNavOriginal(digest){
  const [receipt,original]=await dbOperation('readonly',(_store,receipts,originals)=>Promise.all([request(receipts.get(digest)),request(originals.get(digest))]));
  return verifiedOriginalCopy(original,receipt,digest);
}
// The optional original is separately erasable. Canonical report and receipt
// are not mutated; a subsequent matching reimport can reattach the bytes.
export async function removeAmfiNavOriginal(digest){
  if(typeof digest!=='string'||!(/^[a-f0-9]{64}$/).test(digest))throw new Error('Choose a valid original report digest');
  return dbOperation('readwrite',async (_store,receipts,originals)=>{
    if(!await request(receipts.getKey(digest)))throw new Error('No retained NAV receipt for this digest');
    await request(originals.delete(digest));
  });
}
export async function removeAmfiNavReport(digest){
  return dbOperation('readwrite',(store,receipts,originals)=>Promise.all([request(store.delete(digest)),request(receipts.delete(digest)),request(originals.delete(digest))]));
}

function encodeBytes(bytes){
  let value='';
  for(let i=0;i<bytes.length;i+=8192)value+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(value);
}

export async function snapshotNavArchive(includeOriginals){
  const [reports,receipts,originals]=await dbOperation('readonly',(reports,receipts,originals)=>Promise.all([
    request(reports.getAll()),request(receipts.getAll()),includeOriginals?request(originals.getAll()):[]]));
  return {reports,receipts,originals:originals.map(({digest,source,content})=>({digest,source,base64:encodeBytes(content)}))};
}

function navBackupIndex(values){
  if(!Array.isArray(values)||values.some(r=>!r||!(/^[a-f0-9]{64}$/).test(r.digest)))throw new Error('Invalid NAV backup records');
  const map=new Map(values.map(r=>[r.digest,r]));
  if(map.size!==values.length)throw new Error('Repeated NAV backup report digest');
  return map;
}

export async function verifyNavArchive(section,today){
  const reports=navBackupIndex(section?.reports),receipts=navBackupIndex(section?.receipts),originals=navBackupIndex(section?.originals);
  if(reports.size!==receipts.size)throw new Error('NAV backup report and receipt counts differ');
  for(const [digest,report] of reports){
    await verifyNavReport(report,receipts.get(digest));
    if(report.dates.some(day=>day>today))throw new Error('NAV backup contains a future report date');
  }
  const verified=new Map();
  for(const [digest,file] of originals){
    if(typeof file.base64!=='string'||file.base64.length>4*Math.ceil(MAX/3))throw new Error('Invalid retained NAV original size');
    const content=Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0));
    const original={digest,source:file.source,content},receipt=receipts.get(digest);
    await verifiedOriginalCopy(original,receipt,digest);
    const parsed=parseReport(new TextDecoder('utf-8',{fatal:true}).decode(content),today,file.source);
    if(await sha256Bytes(contentBytes(parsed.rows))!==receipt.canonicalSha256)throw new Error('Retained NAV original and canonical observations differ');
    verified.set(digest,original);
  }
  return verified;
}

export async function stageNavArchive(section,today,scope){
  if(scope===null)throw new Error('NAV restore requires an isolated workspace generation');
  const originals=await verifyNavArchive(section,today);
  return dbOperation('readwrite',(reports,receipts,storedOriginals)=>{
    for(const report of section.reports){
      const restored={...report,backupOnly:!originals.has(report.digest)};
      reports.add(restored);receipts.add(receiptOf(restored));
    }
    for(const original of originals.values())storedOriginals.add(original);
  },scope,{durability:'strict'});
}
