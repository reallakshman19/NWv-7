import { mayPerformSourceAction, isAllowedMarketSourceUrl } from '../../registry/sourceRegistry.js';
import { normalizeFundDirectory } from './instrumentMaster.js';

export const MF_DIRECTORY_URL = 'https://api.mfapi.in/mf';
export function directoryUrl(offset, limit) {
  if (!Number.isSafeInteger(offset) || offset<0 || !Number.isSafeInteger(limit) || limit<1 || limit>1000)
    throw new Error('Choose a page size between 1 and 1000 and a nonnegative offset');
  if (!mayPerformSourceAction('mfapi','BROWSER_FETCH') || !isAllowedMarketSourceUrl('mfapi',MF_DIRECTORY_URL))
    throw new Error('Directory acquisition not permitted');
  return MF_DIRECTORY_URL+'?limit='+limit+'&offset='+offset;
}
export async function acquireDirectoryPage(offset, limit, timeoutMs) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs<1000 || timeoutMs>60000) throw new Error('Choose a timeout from 1000 to 60000 ms');
  const url = directoryUrl(offset,limit), requestedAt=new Date().toISOString();
  const response=await fetch(url,{signal:AbortSignal.timeout(timeoutMs), cache:'no-store', redirect:'error'});
  if (!response.ok) {
    const error=new Error('MFapi catalogue HTTP '+response.status);
    error.status=response.status;
    const retry=response.headers.get('Retry-After');
    error.retryAfter=retry;
    throw error;
  }
  const rows=await response.json(), checkedAt=new Date().toISOString();
  if (!Array.isArray(rows) || rows.length>limit) throw new Error('Directory pagination contract changed; no records replaced');
  const batch=normalizeFundDirectory(rows,checkedAt);
  return {batch,receipt:{kind:'page',url,offset,limit,requestedAt,checkedAt,status:response.status}};
}
