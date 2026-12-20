import {parsePortfolioPositionKey} from './listingIdentity.js';
import {AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL} from '../nav/mfapiHistoryFile.js';
import {validDay} from '../history/historyQuality.js';
import {holdingIdentity,listingFingerprint} from './listingIdentity.js';
import {eodWorkerRequest} from '../eod/eodWorkerClient.js';
const SHA=/^[a-f0-9]{64}$/;
const verifiedMarks=new WeakSet();
export const hasVerifiedLocalSourceMark=source=>!!source&&verifiedMarks.has(source);
export async function lookupLocalSourceMark(transactions,key,date,sourceKind){
  if(!validDay(date))throw new Error('Choose the exact observation date');
  const {identity,reason}=holdingIdentity(transactions,key,date);
  if(!identity)throw new Error(reason);
  const parsed=parsePortfolioPositionKey(key)?.parsed;
  const kind=parsed.type==='FUND'?(sourceKind??AMFI_NAVALL_LOCAL):'EXCHANGE_EOD_LOCAL';
  if(parsed.type==='FUND'&&![AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL].includes(kind)||sourceKind&&sourceKind!==kind)throw new Error('Select a source matching the exact holding');
  const {row,receipt}=await eodWorkerRequest(parsed.type==='FUND'?{kind:'amfi-query',code:parsed.symbol,date,source:kind}:{kind:'exact-mark',key:parsed.key,date,listing:identity});
  if(parsed.type==='FUND'&&(receipt.source!==kind||JSON.stringify(row.isins)!==JSON.stringify(identity.isins)))throw new Error('NAV report ISINs differ from selected scheme identity');
  const price=parsed.type==='FUND'?row.nav:row.close;
  const source={kind,key,date,price,identityFingerprint:listingFingerprint(identity),
    sourceRow:row.sourceRow,reportDigest:receipt.archiveDigest??receipt.digest,decodedDigest:receipt.digest,
    canonicalSha256:receipt.canonicalSha256,fileName:receipt.fileName,observationId:row.id};
  if(!validLocalSourceMark(source,key,price,date,transactions))throw new Error('Source receipt or price precision is incompatible with this portfolio mark');
  verifiedMarks.add(source);return source;
}
export function validLocalSourceMark(source,key,price,date,transactions){
  if(!source||![AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL,'EXCHANGE_EOD_LOCAL'].includes(source.kind)||source.key!==key||source.price!==price||source.date!==date||
      !validDay(date)||!Number.isFinite(price)||price<=0||Math.round(price*10000)/10000!==price||
      !SHA.test(source.reportDigest)||!SHA.test(source.decodedDigest)||!SHA.test(source.canonicalSha256)||
      !Number.isSafeInteger(source.sourceRow)||source.sourceRow<(source.kind===MFAPI_HISTORY_LOCAL?1:2)||typeof source.fileName!=='string'||!source.fileName||typeof source.observationId!=='string'||!source.observationId)return false;
  if(([AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL].includes(source.kind))!==(parsePortfolioPositionKey(key)?.parsed.type==='FUND'))return false;
  try{
    const {identity}=holdingIdentity(transactions,key,date),target=parsePortfolioPositionKey(key);
    if(!identity||!target||source.identityFingerprint!==listingFingerprint(identity))return false;
    const isFund=target.parsed.type==='FUND';
    if(isFund&&source.reportDigest!==source.decodedDigest)return false; // uncompressed NAV original
    const observation=isFund?target.parsed.symbol+'|'+date:[target.base,identity.series,identity.securityId,identity.isins[0]].join('|');
    return source.observationId===observation;
  }catch{return false;}
}
