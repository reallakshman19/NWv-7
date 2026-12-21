// Read-only source-dated account replay. The selected source is explicit;
// saved manual marks are deliberately not used as fallbacks or modified.
import {validDay} from '../history/historyQuality.js';
import {AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL} from '../nav/mfapiHistoryFile.js';
import {parsePortfolioPositionKey} from './listingIdentity.js';
import {lookupLocalSourceMark} from './localSourceMark.js';
import {replayAccountEvents} from './portfolioEvents.js';

export async function readLocalAccountValuation({transactions,events,day,today,fundSource,shouldContinue=()=>true}){
  if(!validDay(day)||!validDay(today)||day>today)throw new Error('Choose a valid valuation date no later than the market day');
  const before=replayAccountEvents(transactions,events,{},day),marks=Object.create(null),checks=[];
  if(before.positions.some(p=>p.units>0&&parsePortfolioPositionKey(p.key)?.parsed.type==='FUND')&&![AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL].includes(fundSource))throw new Error('Choose the fund NAV source explicitly');
  for(const position of before.positions.filter(p=>p.units>0)){
    if(!shouldContinue())return null;
    const target=parsePortfolioPositionKey(position.key);
    try{
      const receipt=await lookupLocalSourceMark(transactions,position.key,day,target.parsed.type==='FUND'?fundSource:'EXCHANGE_EOD_LOCAL');
      if(!shouldContinue())return null;
      marks[position.key]={price:receipt.price,asOfDate:day,localSource:receipt};
      checks.push({key:position.key,receipt});
    }catch(error){checks.push({key:position.key,error:error.message});}
  }
  if(!shouldContinue())return null;
  return {day,fundSource,checks,account:replayAccountEvents(transactions,events,marks,day)};
}
