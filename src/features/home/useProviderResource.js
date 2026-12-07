import { useCallback, useEffect, useRef, useState } from 'react';
import { acquireProviderArticles, mergeProviderRows, normalizeProviderRows } from './providerArticles.js';

// Each invocation owns independent state and cancellation; shared only as a transport lifecycle utility.
function readCache(key) {
  try { const saved = JSON.parse(localStorage.getItem(key)); return Array.isArray(saved?.rows) ? { rows: normalizeProviderRows(saved.rows, 'unknown'), at: Number(saved.at) || 0 } : { rows: [], at: 0 }; }
  catch { return { rows: [], at: 0 }; }
}
export function useProviderResource(cacheKey) {
  const [data, setData] = useState(() => readCache(cacheKey));
  const dataRef = useRef(data);
  const request = useRef(null);
  const busy=useRef(false);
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
    const onWarning = message => { if (active()) setWarnings(old => old.includes(message) ? old : [...old, message]); };
    try {
      await acquireProviderArticles({ signal: controller.signal, force, onWarning, onRows: rows => {
        if (!active()) return;
        const next = { rows: mergeProviderRows(dataRef.current.rows, rows).filter(row => Date.now() - (row.publishedAt || row.observedAt || Date.now()) < 168 * 3600000).sort((a,b) => (b.publishedAt || 0) - (a.publishedAt || 0) || a.key.localeCompare(b.key)).slice(0,3000), at: Date.now() };
        dataRef.current = next;
        setData(next);
      } });
    } catch { onWarning('Refresh failed; retained articles remain available.'); }
    finally {
      if (active()) {
        try { localStorage.setItem(cacheKey, JSON.stringify(dataRef.current)); }
        catch { onWarning('Local cache unavailable; session reading remains available.'); }
        busy.current=false;
        setLoading(false);
      }
    }
  }, [cacheKey]);
  useEffect(() => {
    refresh(false);
    const online = () => refresh(false);
    const clock=setInterval(()=>{if(document.visibilityState==='visible')setNow(Date.now());},60000);
    const resume=()=>{if(document.visibilityState==='visible')setNow(Date.now());};
    document.addEventListener('visibilitychange',resume);
    const timer = setInterval(() => { if (document.visibilityState === 'visible' && !request.current?.signal.aborted) refresh(false); }, 15 * 60000);
    window.addEventListener('online', online);
    return () => { request.current?.abort(); busy.current=false; clearInterval(timer); clearInterval(clock); document.removeEventListener('visibilitychange',resume); window.removeEventListener('online', online); };
  }, [refresh]);
  return { ...data, now, loading, warnings, refresh };
}
