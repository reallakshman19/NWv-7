import {openDB} from '../../../services/indexedDbCache.js';
import {isSourceClock} from '../../contracts/sourceReceipt.js';
import {getMarketSource} from '../../registry/sourceRegistry.js';
import {canonicalIndexId} from './marketIndexSelection.js';

const KEY='market-new.verified-index-quotes.v1';
const INDEX_ID=/^INDEX:(NSE|BSE):[A-Z0-9]{1,32}$/;
const DECIMAL=/^\d{1,12}(?:\.\d{1,8})?$/;
const CHANGE=/^[+-]?\d{1,6}(?:\.\d{1,8})?$/;
const MAX_QUOTES=100;
export const MAX_INDEX_SNAPSHOT_BYTES=128*1024;
const shortText=value=>typeof value==='string'&&value.trim().length>0&&value.length<=240&&
  [...value].every(character=>character.charCodeAt(0)>=32&&character.charCodeAt(0)!==127);
const decimalKey=value=>value.replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');

export function parseLocalIndexSnapshot(document,now=Date.now()){
  if(document?.version!==1||!Array.isArray(document.quotes)||!document.quotes.length||document.quotes.length>MAX_QUOTES){
    throw new Error('Choose a version 1 index snapshot with 1–100 quotes.');
  }
  if(document.ownerVerified!==true||!shortText(document.localUseAndCsvPermission)){
    throw new Error('Owner verification and a local display, retention and CSV permission reference are required.');
  }
  const ids=new Set();
  return document.quotes.map((row,position)=>{
    const fail=reason=>{throw new Error(`Quote ${position+1}: ${reason}.`);};
    if(typeof row?.indexId!=='string'||!INDEX_ID.test(row.indexId)||
      canonicalIndexId({symbol:row.indexId})?.toUpperCase()!==row.indexId||ids.has(row.indexId)){
      fail('expected a unique, exact NSE or BSE index ID');
    }
    if(typeof row.value!=='string'||!DECIMAL.test(row.value)||Number(row.value)<=0)fail('expected a positive decimal value');
    if(!isSourceClock(row.quoteAt)||Date.parse(row.quoteAt)>now)fail('expected the original non-future quote timestamp with its time zone');
    if(!shortText(row.provider)||!shortText(row.sourceReference))fail('provider and original source reference are required');
    const source=row.provider.trim();
    const sourceKey=source.toLowerCase();
    if(['seed','free-open-only','personal-local'].includes(sourceKey)||
      ['DISPLAY_PROVIDER_ONLY','NO_PUBLICATION'].includes(getMarketSource(sourceKey)?.rights)||
      ['tradingview','plenitude connect','nse mcp'].includes(sourceKey))fail('a display-only source or placeholder is ineligible');
    if(row.changePercent!=null&&(typeof row.changePercent!=='string'||!CHANGE.test(row.changePercent)))fail('invalid change percent');
    ids.add(row.indexId);
    return {
      id:row.indexId,value:row.value,asOf:row.quoteAt,source,sourceReference:row.sourceReference.trim(),
      change:row.changePercent==null?null:Number(row.changePercent),
      localUseAndCsvPermission:document.localUseAndCsvPermission.trim(),
    };
  });
}

function mergeLocalIndexQuotes(saved,incoming){
  const merged=new Map(saved.map(row=>[row.id,row]));
  let advanced=0;
  for(const row of incoming){
    const old=merged.get(row.id);
    const delta=old?Date.parse(row.asOf)-Date.parse(old.asOf):1;
    if(delta===0&&(old.source!==row.source||decimalKey(old.value)!==decimalKey(row.value)||old.change!==row.change)){
      throw new Error(`Conflicting observations for ${row.id} at the saved quote timestamp.`);
    }
    if(delta<=0)continue;
    merged.set(row.id,row);
    advanced++;
  }
  return {rows:[...merged.values()],advanced};
}

// Read and merge in the same transaction so an overlapping import cannot roll back a newer quote.
async function localIndexStore(incoming){
  const db=await openDB();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('cache',incoming?'readwrite':'readonly');
      const store=tx.objectStore('cache');
      const request=store.get(KEY);
      let result,problem;
      request.onsuccess=()=>{
        try{
          const saved=request.result??[];
          result=incoming?mergeLocalIndexQuotes(saved,incoming):{rows:saved};
          if(result.advanced)store.put(result.rows,KEY);
        }catch(error){problem=error;tx.abort();}
      };
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(problem??tx.error??new Error('Index snapshot storage was interrupted.'));
    });
  }finally{db.close();}
}

export async function loadLocalIndexSnapshot(){
  return (await localIndexStore()).rows;
}

export function saveLocalIndexSnapshot(document){
  return localIndexStore(parseLocalIndexSnapshot(document));
}
