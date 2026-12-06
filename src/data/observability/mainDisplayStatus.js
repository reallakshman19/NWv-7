import {getMainNewsStatus} from '../../viewModels/mainNewsStatus.js';
import {envelopeReceipt} from './envelopeReceipt.js';
// UI-only correction. Preserve the production envelope and its payload.
// A snapshot is a normal delivery path unless a fallback is actually observed.
export function mainDisplayEnvelope(envelope,now=Date.now()){
 if(!envelope)return envelope;
 const receipt=envelopeReceipt(envelope);
 const producer=typeof receipt.producerTimestamp==='number'?receipt.producerTimestamp:Date.parse(receipt.producerTimestamp);
 const clockValid=Number.isFinite(producer)&&producer>0&&producer<=now+300000;
 const age=clockValid?Math.max(0,now-producer):null;
 const display=getMainNewsStatus(envelope,now);
 let freshness=display.freshness;
 if(freshness!=='empty'&&freshness!=='expired'){
  if(age===null&&freshness==='fresh')freshness='unknown';
  else if(age!==null&&age>=24*3600000)freshness='expired';
  else if(age!==null&&age>=12*3600000&&freshness!=='stale')freshness='stale';
 }
 const fallbackUsed=display.fallbackUsed||receipt.delivery==='fallback'||receipt.delivery==='retained';
 return {...envelope,freshness,fallbackUsed};
}
