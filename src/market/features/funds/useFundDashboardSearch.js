import {useEffect,useState} from 'react';
import {fundClient} from './fundClient.js';

export function useFundDashboardSearch(query, enabled) {
  const [attempt,setAttempt]=useState(0);
  const [response,setResponse]=useState(null);
  useEffect(()=>{
    if(!enabled)return;
    const request=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const rows=await fundClient.searchFunds(query,{signal:request.signal});
        if(!request.signal.aborted)setResponse({query,attempt,rows});
      }catch(error){
        if(!request.signal.aborted)setResponse({query,attempt,rows:[],error:error.message||'MFapi search unavailable'});
      }
    },300);
    return()=>{
      clearTimeout(timer);
      request.abort();
    };
  },[attempt,enabled,query]);
  const current=enabled&&response?.query===query&&response.attempt===attempt?response:null;
  return {rows:current?.rows??[],error:current?.error,loading:enabled&&!current,retry:()=>setAttempt(value=>value+1)};
}
