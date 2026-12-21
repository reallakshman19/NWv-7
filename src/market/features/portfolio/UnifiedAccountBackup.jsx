import React,{useRef,useState} from 'react';
import {decodeAccountBackup} from './portfolioUnifiedBackup.js';
import {downloadLocalBackup,exportAccountSnapshot,readRestoreBasis,restoreAccountSnapshot} from './workspaceBackup.js';

export function UnifiedAccountBackup({portfolio}){
  const [busy,setBusy]=useState(false),[pending,setPending]=useState(null),[status,setStatus]=useState('');
  const restoring=useRef(null);
  async function run(fn){setBusy(true);try{await fn();}catch(e){setStatus(e.message);}finally{setBusy(false);}}
  return <details><summary>Complete account backup / restore</summary>
    <p>Private JSON includes trades, dated marks and cash/share events. Restore creates a new portfolio without overwriting the active ledger.</p>
    <button type="button" disabled={busy} onClick={()=>run(async()=>{
      const {data,trades,events}=await exportAccountSnapshot(portfolio.id);
      downloadLocalBackup(data,'market-account-backup.json');
      setStatus(trades+' trades and '+events+' account events exported.');
    })}>Export complete account backup</button>
    <label>Open complete account backup<input aria-label="Open complete account backup" type="file" accept=".json,application/json" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)run(async()=>{setPending(null);if(file.size>20*1024*1024)throw new Error('Backup exceeds 20 MiB');const expected=readRestoreBasis(),data=decodeAccountBackup(await file.text());setPending({...data,expected});setStatus('Preview only. Confirm to restore as a new account.');});}}/></label>
    {pending&&<><p>{pending.portfolio.name} · {pending.portfolio.transactions.length} trades · {Object.keys(pending.portfolio.manualPriceMarks).length} marks · {pending.events.length} account events</p>
    <button type="button" disabled={busy} onClick={()=>run(async()=>{
      const controller=new AbortController();restoring.current=controller;
      try{
        await restoreAccountSnapshot(pending,pending.expected,controller.signal);
        setStatus('Complete account restored as a new portfolio.');setPending(null);
      }finally{restoring.current=null;}
    })}>Restore as new account</button> <button type="button" onClick={()=>{restoring.current?.abort(new Error('Account restore cancelled'));setPending(null);}}>Cancel restore</button></>}
    <p role="status">{status}</p>
  </details>;
}
