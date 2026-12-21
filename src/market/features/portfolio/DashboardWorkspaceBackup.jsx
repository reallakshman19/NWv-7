import React,{useEffect,useRef,useState} from 'react';
import {exportWorkspaceSnapshot,previewWorkspaceSnapshot,recoverInterruptedWorkspaceRestore,restoreWorkspaceSnapshot} from './workspaceBackup.js';
import {MarketFileButton} from '../../components/MarketFileButton.jsx';
import {saveMarketFile} from '../../components/marketFileSave.js';

export function DashboardWorkspaceBackup({today}){
  const [busy,setBusy]=useState(false),[pending,setPending]=useState(null),[status,setStatus]=useState('');
  const [allowed,setAllowed]=useState(false),[rawAllowed,setRawAllowed]=useState(false),[confirmed,setConfirmed]=useState(false);
  const transfer=useRef(null),dialog=useRef(null);
  const [mode,setMode]=useState('save');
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
  function openMode(next){
    setMode(next);setStatus('');setPending(null);setConfirmed(false);dialog.current.showModal();
  }
  function close(){
    transfer.current?.abort(new Error('Workspace restore cancelled'));
    dialog.current.close();
  }
  return <>
    <div className="market-board-actions">
      <MarketFileButton label="Open workspace backup" className="market-board-button" accept=".json,application/json" disabled={busy} onFiles={([file])=>{
        openMode('open');
        return run(async()=>{setStatus('Verifying backup…');setPending(await previewWorkspaceSnapshot(file,today));setStatus('');});
      }}>Open backup…</MarketFileButton>
      <button type="button" className="market-board-button" disabled={busy} onClick={()=>openMode('save')}>Save backup…</button>
    </div>
    <dialog ref={dialog} className="market-board-dialog" aria-labelledby="workspace-backup-title" onCancel={()=>transfer.current?.abort(new Error('Workspace restore cancelled'))}>
    <header className="market-board-heading"><h2 id="workspace-backup-title">{mode==='save'?'Save workspace backup':'Restore workspace'}</h2><button className="market-board-button" type="button" onClick={close}>Close</button></header>
    {mode==='save'&&<div className="market-backup-options">
      <label><input type="checkbox" checked={allowed} onChange={event=>setAllowed(event.target.checked)} disabled={busy}/> Authorized local copy of report observations</label>
      <label><input type="checkbox" checked={rawAllowed} onChange={event=>setRawAllowed(event.target.checked)} disabled={!allowed||busy}/> Include authorized NAV originals</label>
      <button type="button" className="market-board-button market-board-primary" disabled={!allowed||busy} onClick={()=>run(async()=>{
        setStatus('');
        const saved=await saveMarketFile('market-workspace-backup-'+today+'.json','application/json',async()=>{
          setStatus('Preparing backup…');return exportWorkspaceSnapshot(today,rawAllowed);
        });
        setStatus(saved?'Backup saved':'');
      })}>Save as…</button>
    </div>}
    {pending&&<>
      <div role="status">{pending.accounts.length} accounts · {pending.document.archive.eod.sessions.length} sessions · {pending.document.archive.eod.sessionRevisions.length} revisions · {pending.document.archive.nav.reports.length} NAV reports · {pending.document.archive.nav.originals.length} originals</div>
      <label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} disabled={busy}/> Authorized to retain these records and replace the active workspace</label>
      <button type="button" className="market-board-button market-board-primary" disabled={busy||!confirmed} onClick={()=>run(async()=>{
        const controller=new AbortController();transfer.current=controller;
        setStatus('Preparing the restored workspace…');
        try{
          await restoreWorkspaceSnapshot(pending,today,controller.signal);
          setPending(null);setConfirmed(false);setStatus('Accounts and report archives restored together.');
        }finally{transfer.current=null;}
      })}>Restore workspace</button>
    </>}
    {status&&<div role="status" className="market-board-notice">{status}</div>}
  </dialog>
  </>;
}
