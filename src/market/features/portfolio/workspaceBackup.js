import { ACCOUNT_STAGE_KEY,EOD_DB,EVENT_DB,NAV_DB,WORKSPACE_ROOT_KEY,WORKSPACE_STAGE_KEY,WORKSPACE_WRITE_KEY,
  readWorkspaceRoot,scopedDatabase,withWorkspaceLock } from '../../contracts/marketWorkspaceState.js';
import { publishArchiveChange,workspaceArchiveRequest } from '../eod/eodWorkerClient.js';
import { sha256Bytes } from '../eod/eodIntegrity.js';
import { deletePortfolioEvents,readEvents,stageAccountEvents } from './portfolioEventStore.js';
import { decodeAccountBackup,encodeAccountBackup,UNIFIED_FORMAT } from './portfolioUnifiedBackup.js';
import { findNewOversell } from './portfolioEvents.js';
import { MAX_PORTFOLIOS,portfolioStore,prepareImportedPortfolios } from './portfolioStore.js';

const FORMAT='nw-market-workspace-backup-v1';
export const WORKSPACE_BACKUP_MAX=256*1024*1024;
const accountId=id=>typeof id==='string'&&id.length>0&&id.length<=160&&!id.includes('|');
const utf8=new TextEncoder();

export function downloadLocalBackup(data,name){
  const blob=data instanceof Blob?data:new Blob([data],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=Object.assign(document.createElement('a'),{href:url,download:name,hidden:true});
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export function readRestoreBasis(){
  const raw=localStorage.getItem(WORKSPACE_ROOT_KEY),write=localStorage.getItem(WORKSPACE_WRITE_KEY);
  return {raw,write,root:readWorkspaceRoot(raw)};
}

function requireSameBasis(expected){
  const current=readRestoreBasis();
  if(!current.root)throw new Error('The local portfolio workspace is unavailable');
  if(current.raw!==expected.raw||current.write!==expected.write)throw new Error('The local workspace changed. Open and review the backup again.');
  return current.root;
}

function removeDatabase(name){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.deleteDatabase(name);
    request.onsuccess=resolve;request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Close other Market tabs, then retry interrupted restore cleanup'));
  });
}

// Called under the write lock. The published root is the only commit record.
async function recoverStaging(){
  const root=readWorkspaceRoot(),active=root?.archiveGeneration??null;
  const workspacePending=localStorage.getItem(WORKSPACE_STAGE_KEY);
  if(workspacePending){
    if(workspacePending!==active){
      const outcomes=await Promise.allSettled([EOD_DB,NAV_DB,EVENT_DB].map(name=>removeDatabase(scopedDatabase(name,workspacePending))));
      const failed=outcomes.find(outcome=>outcome.status==='rejected');
      if(failed)throw failed.reason;
    }
    localStorage.removeItem(WORKSPACE_STAGE_KEY);
  }
  const accountPending=localStorage.getItem(ACCOUNT_STAGE_KEY);
  if(accountPending){
    const saved=JSON.parse(accountPending);
    if(!/^p_[a-f0-9-]{36}$/.test(saved.id)||(saved.generation!==null&&typeof saved.generation!=='string'))throw new Error('Unreadable account restore journal');
    if(saved.generation!==active||!root?.portfolios.some(p=>p.id===saved.id))await deletePortfolioEvents(saved.id,saved.generation);
    localStorage.removeItem(ACCOUNT_STAGE_KEY);
  }
}

export function recoverInterruptedWorkspaceRestore(){
  if(!localStorage.getItem(WORKSPACE_STAGE_KEY)&&!localStorage.getItem(ACCOUNT_STAGE_KEY))return Promise.resolve();
  return withWorkspaceLock(recoverStaging);
}

function prepareAccounts(accounts){
  if(!Array.isArray(accounts)||!accounts.length||accounts.length>MAX_PORTFOLIOS||accounts.some(a=>!accountId(a?.portfolio?.id))||
    new Set(accounts.map(a=>a.portfolio.id)).size!==accounts.length)throw new Error('Invalid or repeated workspace account ID');
  const decoded=accounts.map(account=>decodeAccountBackup({format:UNIFIED_FORMAT,...account}));
  const prepared=prepareImportedPortfolios(decoded.map(account=>account.portfolio));
  if(!prepared.ok)throw new Error(prepared.errors.join(', '));
  return prepared.portfolios.map((portfolio,index)=>{
    const events=decoded[index].events;
    const oversell=findNewOversell([],portfolio.transactions,[],events);
    if(oversell)throw new Error('Invalid backup account: '+oversell.message);
    return {portfolio,events};
  });
}

export async function exportAccountSnapshot(portfolioId){
  return withWorkspaceLock(async()=>{
    await recoverStaging();
    const basis=readRestoreBasis(),portfolio=basis.root?.portfolios.find(p=>p.id===portfolioId);
    if(!portfolio)throw new Error('The selected account is no longer available');
    const events=await readEvents(portfolioId,basis.root.archiveGeneration??null);
    requireSameBasis(basis);
    return {data:encodeAccountBackup(portfolio,events),trades:portfolio.transactions.length,events:events.length};
  });
}

export async function restoreAccountSnapshot(account,expected,signal){
  const id='p_'+crypto.randomUUID();
  const [{portfolio,events}]=prepareAccounts([{...account,portfolio:{...account.portfolio,id}}]);
  return withWorkspaceLock(async()=>{
    await recoverStaging();
    signal?.throwIfAborted();
    const root=requireSameBasis(expected),generation=root.archiveGeneration??null;
    if(root.portfolios.length===MAX_PORTFOLIOS)throw new Error('The local portfolio limit has been reached');
    localStorage.setItem(ACCOUNT_STAGE_KEY,JSON.stringify({id,generation}));
    try{
      if(events.length)await stageAccountEvents([{portfolioId:id,events}],generation);
      signal?.throwIfAborted();
      requireSameBasis(expected);
      portfolioStore.publishRestoredWorkspace([...root.portfolios,portfolio],id,generation,expected.raw);
    }finally{
      await clearSettledStaging();
    }
  });
}

async function clearSettledStaging(){
  // A blocked cleanup keeps the journal for the next open. It cannot change the
  // result of a publication or turn an interrupted restore into a success.
  try{await recoverStaging();}catch{/* retry from the retained journal */}
}

export async function exportWorkspaceSnapshot(today,includeOriginals){
  const payload=await withWorkspaceLock(async()=>{
    await recoverStaging();
    const basis=readRestoreBasis(),root=requireSameBasis(basis),generation=root.archiveGeneration??null;
    const [accounts,archive]=await Promise.all([
      Promise.all(root.portfolios.map(async portfolio=>({portfolio,events:await readEvents(portfolio.id,generation)}))),
      workspaceArchiveRequest({kind:'archive-snapshot',generation,today,includeOriginals}),
    ]);
    requireSameBasis(basis);
    return {createdAt:new Date().toISOString(),activePortfolioId:root.activePortfolioId,accounts,archive};
  });
  const contents=JSON.stringify(payload);
  const bytes=utf8.encode(contents);
  if(bytes.length>WORKSPACE_BACKUP_MAX-1024)throw new Error('Workspace backup exceeds 256 MiB');
  return new Blob([`{"format":"${FORMAT}","sha256":"${await sha256Bytes(bytes)}","payload":`,contents,'}'],{type:'application/json'});
}

export async function previewWorkspaceSnapshot(file,today){
  const expected=readRestoreBasis();
  if(!file.size||file.size>WORKSPACE_BACKUP_MAX)throw new Error('Choose a nonempty workspace backup up to 256 MiB');
  const document=JSON.parse(await file.text());
  if(document?.format!==FORMAT||!document.payload||!(/^[a-f0-9]{64}$/).test(document.sha256))throw new Error('Invalid workspace backup format');
  const payload=document.payload;
  if(await sha256Bytes(utf8.encode(JSON.stringify(payload)))!==document.sha256)throw new Error('Workspace backup integrity check failed');
  const accounts=prepareAccounts(payload.accounts);
  if(!accounts.some(a=>a.portfolio.id===payload.activePortfolioId))throw new Error('Invalid active account in workspace backup');
  await workspaceArchiveRequest({kind:'archive-verify',archive:payload.archive,today});
  return {document:payload,accounts,expected};
}

export async function restoreWorkspaceSnapshot(preview,today,signal){
  return withWorkspaceLock(async()=>{
    await recoverStaging();
    signal?.throwIfAborted();
    requireSameBasis(preview.expected);
    const {document,accounts}=preview,generation='restore-'+crypto.randomUUID();
    localStorage.setItem(WORKSPACE_STAGE_KEY,generation);
    try{
      const results=await Promise.allSettled([
        stageAccountEvents(accounts.map(a=>({portfolioId:a.portfolio.id,events:a.events})),generation),
        workspaceArchiveRequest({kind:'archive-stage',archive:document.archive,today,generation}),
      ]);
      const error=results.find(result=>result.status==='rejected');
      if(error)throw error.reason;
      signal?.throwIfAborted();
      requireSameBasis(preview.expected);
      portfolioStore.publishRestoredWorkspace(accounts.map(a=>a.portfolio),document.activePortfolioId,generation,preview.expected.raw);
      publishArchiveChange();
    }finally{
      await clearSettledStaging();
    }
  });
}
