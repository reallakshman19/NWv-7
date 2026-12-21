import { ALL_RATES_TODAY_FX_SOURCE_ID } from '../../registry/sourceRegistry.js';
import { qualifyPriceObservation } from '../../contracts/priceObservation.js';
import { projectReferenceObservation } from '../../services/referenceAcquisition.js';

export function qualifiedRetainedFxReceipt(payload, receipt, now=Date.now()) {
  if (!receipt || receipt.sourceId===ALL_RATES_TODAY_FX_SOURCE_ID || receipt.providerAsOf!==payload?.date ||
      !receipt.checkedAt || Date.parse(receipt.checkedAt)>now || receipt.transportStatus!==200) return null;
  const instrument={instrumentId:'FX:'+payload.base+'/'+payload.quote,type:'FX',currency:payload.quote,displayName:payload.base+'/'+payload.quote};
  try {
    const projected=projectReferenceObservation({instrument,sourceId:receipt.sourceId,kind:'FX_REFERENCE'},{...payload,receipt},Number(payload.rate));
    return qualifyPriceObservation({instrument,...projected}).ok?receipt:null;
  }catch{return null;}
}
