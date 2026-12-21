import React,{useEffect,useRef,useState} from 'react';
import {downloadLocalBackup,exportWorkspaceSnapshot,previewWorkspaceSnapshot,recoverInterruptedWorkspaceRestore,restoreWorkspaceSnapshot} from './workspaceBackup.js';

export function WorkspaceBackup({today}){
  const [busy,setBusy]=useState(false),[pending,setPending]=useState(null),[status,setStatus]=useState('');
  const [allowed,setAllowed]=useState(false),[rawAllowed,setRawAllowed]=useState(false),[confirmed,setConfirmed]=useState(false);
  const transfer=useRef(null);
  useEffect(()=>{
    let current=true;
    recoverInterruptedWorkspaceRestore().catch(error=>{if(current)setStatus(error.message);});
    return()=>{current=false;transfer.current?.abort(new Error('Workspace restore cancelled'));};
  },[]);
  async function run(action){
    setBusy(true);
    try{await action();}
    catch(error){setStatus(error.message);}
    finally{setBusy(false);}
  }
  return <details>
    <summary>Account and report archive backup</summary>
    <p>A private backup contains all local accounts, trades, marks, events, exchange reports, revisions and NAV receipts. Restore replaces the active accounts and report archives together. Export the current workspace first if you need a copy.</p>
    <p>Report histories in a backup contain source observations. Keep the backup local and include data only where retention and backup are permitted.</p>
    <label><input type="checkbox" checked={allowed} onChange={event=>setAllowed(event.target.checked)} disabled={busy}/> I am authorized to make a local backup of these report observations</label>
    <label><input type="checkbox" checked={rawAllowed} onChange={event=>setRawAllowed(event.target.checked)} disabled={!allowed||busy}/> Include retained NAV originals that I am authorized to copy</label>
    <button type="button" disabled={!allowed||busy} onClick={()=>run(async()=>{
      setStatus('Checking a consistent local snapshot…');
      const backup=await exportWorkspaceSnapshot(today,rawAllowed);
      downloadLocalBackup(backup,'market-workspace-backup-'+today+'.json');
      setStatus('Account and report archive backup saved locally.');
    })}>Export workspace backup</button>
    <label>Open workspace backup<input type="file" accept=".json,application/json" disabled={busy} onChange={event=>{
      const file=event.target.files?.[0];event.target.value='';
      if(file)void run(async()=>{
        setPending(null);setConfirmed(false);setStatus('Checking the backup and retained receipts…');
        setPending(await previewWorkspaceSnapshot(file,today));
        setStatus('Preview ready. The active workspace is still open.');
      });
    }}/></label>
    {pending&&<>
      <p>{pending.accounts.length} accounts · {pending.document.archive.eod.sessions.length} exchange sessions · {pending.document.archive.eod.sessionRevisions.length} retained revisions · {pending.document.archive.nav.reports.length} NAV reports · {pending.document.archive.nav.originals.length} retained NAV originals</p>
      <p>Restored exchange receipts and NAV receipts without an included, verified original need the authorized original before they can qualify exact marks.</p>
      <label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} disabled={busy}/> I can retain these records and want to replace the active workspace</label>
      <button type="button" disabled={busy||!confirmed} onClick={()=>run(async()=>{
        const controller=new AbortController();transfer.current=controller;
        setStatus('Preparing the restored workspace…');
        try{
          await restoreWorkspaceSnapshot(pending,today,controller.signal);
          setPending(null);setConfirmed(false);setStatus('Accounts and report archives restored together.');
        }finally{transfer.current=null;}
      })}>Restore workspace</button>
      <button type="button" onClick={()=>{
        transfer.current?.abort(new Error('Workspace restore cancelled'));
        setPending(null);setConfirmed(false);
        setStatus(transfer.current?'Cancelling the staged restore…':'Workspace restore cancelled.');
      }}>Cancel workspace restore</button>
    </>}
    {status&&<p role="status">{status}</p>}
  </details>;
}
