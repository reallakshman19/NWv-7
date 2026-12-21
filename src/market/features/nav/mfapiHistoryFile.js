// Explicitly imported original response from the documented free MFapi history
// endpoint. It is not an official AMFI NAVAll report or proof of issuer rights.
import {canonicalFundCode} from '../../contracts/instrumentIdentity.js';
import {validDay} from '../history/historyQuality.js';
import {normalizeDateToIso} from '../funds/fundMath.js';
const isValidIsin=v=>/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(v);
export const MFAPI_HISTORY_LOCAL='MFAPI_HISTORY_LOCAL';
export const AMFI_NAVALL_LOCAL='AMFI_NAVALL_LOCAL';
export function mfapiHistoryMetadata(payload){
  const meta=payload?.meta,code=canonicalFundCode(meta?.scheme_code),name=typeof meta?.scheme_name==='string'?meta.scheme_name.trim():'';
  if(payload?.status!=='SUCCESS'||!code||!name||!Array.isArray(payload.data))throw new Error('Expected original successful MFapi scheme history JSON');
  const raw=[meta.isin_growth,meta.isin_div_reinvestment].filter(x=>x!=null&&x!=='');
  if(raw.some(v=>typeof v!=='string'||!isValidIsin(v)))throw new Error('Invalid MFapi scheme ISIN');
  return {code,name,isins:[...new Set(raw)].sort(),directoryRow:{schemeCode:code,schemeName:name,isinGrowth:meta.isin_growth,isinDivReinvestment:meta.isin_div_reinvestment}};
}
export function parseMfapiHistoryFile(text,today){
  if(!validDay(today))throw new Error('A valid valuation-day cutoff is required');
  const payload=JSON.parse(text.replace(/^\uFEFF/,'')),{code,name,isins,directoryRow}=mfapiHistoryMetadata(payload);
  const primaryIsin=directoryRow.isinGrowth||null,reinvestmentIsin=directoryRow.isinDivReinvestment||null;
  const map=new Map();let rejected=0,duplicates=0;
  for(const [index,item] of payload.data.entries()){
    const date=normalizeDateToIso(item?.date),navText=item?.nav,nav=Number(navText);
    if(!date||date>today||typeof navText!=='string'||!/^\d+(?:\.\d+)?$/.test(navText)||!Number.isFinite(nav)||nav<=0){rejected++;continue;}
    const id=code+'|'+date,prior=map.get(id);
    if(prior){if(prior.navText!==navText)throw new Error('Conflicting MFapi NAV observation '+id);duplicates++;continue;}
    map.set(id,{id,key:'FUND:'+code,code,date,nav,navText,name,isins,sourceRow:index+1,primaryIsin,reinvestmentIsin});
  }
  if(!map.size)throw new Error('No eligible positive dated MFapi NAV observations');
  return {rows:[...map.values()],received:payload.data.length,rejected,duplicates,dates:[...new Set([...map.values()].map(r=>r.date))].sort(),
    providerUrl:'https://api.mfapi.in/mf/'+code};
}
