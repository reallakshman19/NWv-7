import {validDay} from '../history/historyQuality.js';
export function parseReceiptManifest(input){
  if(!input||input.version!==1||!Array.isArray(input.receipts)||input.receipts.length>10000)throw new Error('Expected version 1 producer receipt manifest');
  const ids=new Set();
  return input.receipts.map(r=>{
    if(!r||!['NSE','BSE'].includes(r.venue)||!validDay(r.date)||r.id!==r.venue+'|'+r.date||
      !/^[a-f0-9]{64}$/i.test(r.digest)||!Number.isSafeInteger(r.accepted)||r.accepted<=0||
      !Number.isFinite(Date.parse(r.importedAt))||typeof r.fileName!=='string'||!r.fileName||/[\\/]/.test(r.fileName)||ids.has(r.id))
      throw new Error('Invalid or repeated producer receipt: '+(r?.id??'unknown'));
    ids.add(r.id);return {id:r.id,venue:r.venue,date:r.date,digest:r.digest.toLowerCase(),accepted:r.accepted,importedAt:r.importedAt,fileName:r.fileName};
  });
}
export function reconcileReceipts(manifest,local){
  const map=new Map(local.map(r=>[r.id,r]));
  return manifest.map(r=>{const l=map.get(r.id);return {...r,state:!l?'MISSING':l.digest===r.digest&&l.accepted===r.accepted?'MATCHED':'CONFLICT'};});
}
export function verifyManifestSession(session,manifest){
  const expected=manifest.find(r=>r.id===session.id);
  if(!expected||expected.digest!==session.digest||expected.accepted!==session.accepted)
    throw new Error('Report does not match manifest venue/date/digest/row count');
  return expected;
}
