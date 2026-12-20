import React,{useState} from 'react';
import {readEvents,saveEvents,deletePortfolioEvents} from './portfolioEventStore.js';
import {encodeAccountBackup,decodeAccountBackup} from './portfolioUnifiedBackup.js';
// Restore to a fresh ID. Stage events before publishing the portfolio so a
// failed ledger commit cannot leave a visible account with missing events.
export function UnifiedAccountBackup({portfolio,actions}){
  const [busy,setBusy]=useState(false),[pending,setPending]=useState(null),[status,setStatus]=useState('');
  async function run(fn){setBusy(true);try{await fn();}catch(e){setStatus(e.message);}finally{setBusy(false);}}
  return <details><summary>Complete account backup / restore</summary>
    <p>Private JSON includes trades, dated marks and cash/share events. Restore creates a new portfolio without overwriting the active ledger.</p>
    <button type="button" disabled={busy} onClick={()=>run(async()=>{
      const events=await readEvents(portfolio.id),data=encodeAccountBackup(portfolio,events),url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='market-account-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setStatus(portfolio.transactions.length+' trades and '+events.length+' account events exported.');
    })}>Export complete account backup</button>
    <label>Open complete account backup<input aria-label="Open complete account backup" type="file" accept=".json,application/json" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)run(async()=>{setPending(null);if(file.size>20*1024*1024)throw new Error('Backup exceeds 20 MiB');const data=decodeAccountBackup(await file.text());setPending(data);setStatus('Preview only. Confirm to restore as a new account.');});}}/></label>
    {pending&&<><p>{pending.portfolio.name} · {pending.portfolio.transactions.length} trades · {Object.keys(pending.portfolio.manualPriceMarks).length} marks · {pending.events.length} account events</p>
    <button type="button" disabled={busy} onClick={()=>run(async()=>{
      const id='p_'+crypto.randomUUID(),copy={...pending.portfolio,id},payload=JSON.stringify({version:1,portfolio:copy});let staged=false;
      try{
        if(pending.events.length){await saveEvents(id,pending.events);staged=true;}
        const result=await actions.runOwnedMutation(()=>actions.importJson(payload,'NEW_PORTFOLIO'));
        if(!result?.ok)throw new Error(result?.errors?.join('; ')||result?.error||'Ledger restore failed');
        setStatus('Complete account restored as a new portfolio.');setPending(null);
      }catch(e){
        if(staged)try{await deletePortfolioEvents(id);}catch(cleanup){throw new Error(e.message+'; staged events could not be removed for '+id+'. Original backup remains intact.');}
        throw e;
      }
    })}>Restore as new account</button> <button type="button" disabled={busy} onClick={()=>setPending(null)}>Cancel restore</button></>}
    <p role="status">{status}</p>
  </details>;
}
