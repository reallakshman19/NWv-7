import React,{useState} from 'react';
import {FINAL_CASH_PROFILE} from './eodSession.js';
import {eodWorkerRequest} from './eodWorkerClient.js';

export function EodRevisionReview({receipt,busy,onResolved,onError}){
  const [choice,setChoice]=useState(''),[reference,setReference]=useState(''),[saving,setSaving]=useState(false);
  const pending=receipt.revisions.filter(r=>r.state==='PENDING');
  async function resolve(event){
    event.preventDefault();
    if(saving||!choice||!reference.trim())return;
    setSaving(true);
    try{
      await eodWorkerRequest({kind:'resolve-revision',id:receipt.id,choice,reference,
        expected:receipt.archiveDigest??null,pending:pending.map(r=>r.id)});
      onResolved();
    }catch(error){onError(error.message);}
    finally{setSaving(false);}
  }
  return <details><summary>{receipt.venue} {receipt.date} · {receipt.revisionPending?'Review conflicting reports':'Retained report revisions'}</summary>
    <p>Active file <strong>{receipt.fileName}</strong> · original SHA-256 {receipt.archiveDigest??'unavailable'}</p>
    <ul>{receipt.revisions.map(({id,state,receipt:r})=><li key={id}>{state} · {r.fileName} · {r.accepted} rows · <span title={r.archiveDigest}>original SHA-256 {r.archiveDigest?.slice(0,24)??'unavailable'}</span></li>)}</ul>
    {receipt.revisionDecision&&<p>Source reference recorded {receipt.revisionDecision.recordedAt} · {receipt.revisionDecision.reference}</p>}
    {receipt.revisionPending&&<form onSubmit={resolve}>
      <p>Check the source correction or confirmation for this date before choosing a version. Exact marks are unavailable while review is pending.</p>
      <label>Report version to use<select value={choice} onChange={event=>setChoice(event.target.value)}>
        <option value="">Choose after verifying the source</option>
        {receipt.profile===FINAL_CASH_PROFILE&&<option value="active">Keep active · {receipt.archiveDigest?.slice(0,24)}</option>}
        {pending.map(r=><option value={r.id} key={r.id}>Select retained · {r.receipt.archiveDigest.slice(0,24)}</option>)}
      </select></label>
      <label>Source correction or confirmation reference<input value={reference} onChange={event=>setReference(event.target.value)} maxLength={1000} required/></label>
      <button type="submit" disabled={busy||saving||!choice||!reference.trim()}>Record report decision</button>
    </form>}
  </details>;
}
