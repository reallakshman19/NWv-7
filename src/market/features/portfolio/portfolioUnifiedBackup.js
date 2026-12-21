import {normalizePortfolioEvent} from './portfolioEvents.js';
import {validateTransactionInputs} from './portfolioAccounting.js';
export const UNIFIED_FORMAT='nw-market-portfolio-account-v1';
export function encodeAccountBackup(portfolio,events){
  return JSON.stringify({format:UNIFIED_FORMAT,exportedAt:new Date().toISOString(),portfolio:{...portfolio},events:events.map(normalizePortfolioEvent)},null,2);
}
export function decodeAccountBackup(raw){
  const data=JSON.parse(raw),p=data?.portfolio;
  if(data?.format!==UNIFIED_FORMAT||!p||typeof p.name!=='string'||!p.name.trim()||!Array.isArray(p.transactions)||!Array.isArray(data.events)||
    !p.manualPriceMarks||typeof p.manualPriceMarks!=='object'||Array.isArray(p.manualPriceMarks))
    throw new Error('Invalid unified account backup');
  const tradeIds=new Set();
  for(const t of p.transactions){
    if(!t.id||tradeIds.has(t.id)||!validateTransactionInputs(t).ok)throw new Error('Invalid or repeated trade ID in backup');
    tradeIds.add(t.id);
  }
  const ids=new Set(),events=data.events.map(normalizePortfolioEvent);
  for(const e of events){if(ids.has(e.id)||tradeIds.has(e.id))throw new Error('Repeated account event ID in backup');ids.add(e.id);}
  return {portfolio:p,events};
}
