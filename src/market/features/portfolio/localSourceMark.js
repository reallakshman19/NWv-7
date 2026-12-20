import {parsePortfolioInstrumentKey} from '../../contracts/instrumentIdentity.js';
import {validDay} from '../history/historyQuality.js';
import {holdingIdentity,listingFingerprint} from './listingIdentity.js';
import {eodWorkerRequest} from '../eod/eodWorkerClient.js';
const SHA=/^[a-f0-9]{64}$/;
const verifiedMarks=new WeakSet();
export const hasVerifiedLocalSourceMark=source=>!!source&&verifiedMarks.has(source);
export async function lookupLocalSourceMark(transactions,key,date){
  if(!validDay(date))throw new Error('Choose the exact observation date');
  const {identity,reason}=holdingIdentity(transactions,key,date);
  if(!identity)throw new Error(reason);
  const parsed=parsePortfolioInstrumentKey(key);
  const {row,receipt}=await eodWorkerRequest(parsed.type==='FUND'?{kind:'amfi-query',code:parsed.symbol,date}:{kind:'exact-mark',key,date,listing:identity});
  if(parsed.type==='FUND'&&JSON.stringify(row.isins)!==JSON.stringify(identity.isins))throw new Error('NAV report ISINs differ from selected scheme identity');
  const price=parsed.type==='FUND'?row.nav:row.close;
  const source={kind:parsed.type==='FUND'?'AMFI_NAVALL_LOCAL':'EXCHANGE_EOD_LOCAL',key,date,price,identityFingerprint:listingFingerprint(identity),
    sourceRow:row.sourceRow,reportDigest:receipt.archiveDigest??receipt.digest,decodedDigest:receipt.digest,
    canonicalSha256:receipt.canonicalSha256,fileName:receipt.fileName,observationId:row.id};
  if(!validLocalSourceMark(source,key,price,date,transactions))throw new Error('Source receipt or price precision is incompatible with this portfolio mark');
  verifiedMarks.add(source);return source;
}
export function validLocalSourceMark(source,key,price,date,transactions){
  if(!source||!['AMFI_NAVALL_LOCAL','EXCHANGE_EOD_LOCAL'].includes(source.kind)||source.key!==key||source.price!==price||source.date!==date||
      !validDay(date)||!Number.isFinite(price)||price<=0||Math.round(price*10000)/10000!==price||
      !SHA.test(source.reportDigest)||!SHA.test(source.decodedDigest)||!SHA.test(source.canonicalSha256)||
      !Number.isSafeInteger(source.sourceRow)||source.sourceRow<2||typeof source.fileName!=='string'||!source.fileName||typeof source.observationId!=='string'||!source.observationId)return false;
  if((source.kind==='AMFI_NAVALL_LOCAL')!==key.startsWith('FUND:'))return false;
  try{const {identity}=holdingIdentity(transactions,key,date);return !!identity&&source.identityFingerprint===listingFingerprint(identity);}catch{return false;}
}
