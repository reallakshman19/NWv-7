import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { acquireProviderArticles, mergeProviderRows, normalizeProviderRows, filterHomeSections } from './providerArticles.js';

import {beginOperation} from '../../data/diagnosticsStore.js';
import {normalizeAcquisition} from './homeSettings.js';

// Each invocation owns independent state and cancellation; shared only as a transport lifecycle utility.
function readCache(key) {
  try { const saved = JSON.parse(localStorage.getItem(key)); return Array.isArray(saved?.rows) ? { rows: normalizeProviderRows(saved.rows, 'unknown'), at: Number(saved.at) || 0 } : { rows: [], at: 0 }; }
  catch { return { rows: [], at: 0 }; }
}
export function useProviderResource(cacheKey,mode,acquisitionKey) {
  const acquisition=useMemo(()=>normalizeAcquisition(JSON.parse(acquisitionKey)),[acquisitionKey]);
  const [data, setData] = useState(() => readCache(cacheKey));
  const dataRef = useRef(data);
  const request = useRef(null);
  const busy=useRef(false);
  const pendingWrite=useRef(null);
  const [loading, setLoading] = useState(false);
  const [now,setNow]=useState(Date.now);
  const [warnings, setWarnings] = useState([]);
  const refresh = useCallback(async (force = true) => {
    if(!force&&busy.current)return;
    request.current?.abort();
    busy.current=true;
    const controller = new AbortController();
    request.current = controller;
    const active = () => request.current === controller && !controller.signal.aborted;
    setLoading(true);
    setWarnings([]);
    const finish=beginOperation({moduleId:'sections',scopeId:mode,operation:'home-acquisition',stage:'acquisition'});
    let received=0,warned=false;
    const onWarning = message => { warned=true; if (active()) setWarnings(old => old.includes(message) ? old : [...old, message]); };
    try {
      await acquireProviderArticles({ signal: controller.signal, force, preferences:acquisition, onWarning, onRows: rows => {
        if (!active()) return;
        received+=rows.length;
        const next = { rows: mergeProviderRows(dataRef.current.rows, rows).filter(row => Date.now() - (row.publishedAt || row.observedAt || Date.now()) < 168 * 3600000).sort((a,b) => (b.publishedAt || 0) - (a.publishedAt || 0) || a.key.localeCompare(b.key)).slice(0,3000), at: Date.now() };
        dataRef.current = next;
        setData(next);
        if(pendingWrite.current===null)pendingWrite.current=setTimeout(()=>{
          pendingWrite.current=null;
          try{localStorage.setItem(cacheKey,JSON.stringify(dataRef.current));}catch{onWarning('Local cache unavailable; session reading remains available.');}
        },400);
      } });
    } catch { onWarning('Refresh failed; retained articles remain available.'); }
    finally {
      finish({outcome:!active()?'cancelled':received?(warned?'partial':'success'):warned?'failed':'empty',usable:received>0,coverage:received?(warned?'partial':'unknown'):'none',metrics:{outputCount:received}});
      if (active()) {
        clearTimeout(pendingWrite.current);pendingWrite.current=null;
        try { localStorage.setItem(cacheKey, JSON.stringify(dataRef.current)); }
        catch { onWarning('Local cache unavailable; session reading remains available.'); }
        busy.current=false;
        setLoading(false);
      }
    }
  }, [cacheKey,mode,acquisition]);
  useEffect(() => {
    refresh(false);
    const online = () => refresh(false);
    const clock=setInterval(()=>{if(document.visibilityState==='visible')setNow(Date.now());},60000);
    const resume=()=>{if(document.visibilityState==='visible')setNow(Date.now());};
    document.addEventListener('visibilitychange',resume);
    const timer = setInterval(() => { if (document.visibilityState === 'visible' && !request.current?.signal.aborted) refresh(false); }, acquisition.refreshMinutes * 60000);
    window.addEventListener('online', online);
    return () => { request.current?.abort(); busy.current=false; if(pendingWrite.current!==null){clearTimeout(pendingWrite.current);pendingWrite.current=null;try{localStorage.setItem(cacheKey,JSON.stringify(dataRef.current));}catch{/* advisory */}} clearInterval(timer); clearInterval(clock); document.removeEventListener('visibilitychange',resume); window.removeEventListener('online', online); };
  }, [refresh,cacheKey,acquisition.refreshMinutes]);
  const visibleRows=useMemo(()=>filterHomeSections(data.rows,acquisition.sections),[data.rows,acquisition.sections]);
  return { ...data, rows:visibleRows, now, loading, warnings, refresh };
}
