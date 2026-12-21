import {useEffect,useState} from 'react';
import {NSE_DASHBOARD_INDICES} from '../indices/nseDashboardIndices.js';

const EMPTY_QUOTES=[];

function observationOrder(row){
  const time=Date.parse(row.asOf);
  const date=row.date??(Number.isFinite(time)?new Date(time+330*60_000).toISOString().slice(0,10):'');
  return `${date}/${row.kind==='close'?1:0}/${Number.isFinite(time)?new Date(time).toISOString():''}`;
}

function keepLatestRows(previous=[],incoming=[]){
  const rows=new Map(previous.map(row=>[row.id,row]));
  for(const row of incoming){
    const saved=rows.get(row.id);
    if(!saved||observationOrder(row)>=observationOrder(saved))rows.set(row.id,row);
  }
  return [...rows.values()];
}

function keepLatestActivity(previous,incoming){
  if(!incoming)return previous;
  return previous&&Date.parse(previous.asOf)>Date.parse(incoming.asOf)?previous:incoming;
}

function combineResult(previous,data,query){
  const rows=keepLatestRows(previous?.rows,data.rows);
  if(query.kind!=='market')return {data:{...data,rows}};
  const requested=new Set(query.symbols.map(symbol=>`NSE:${symbol}`));
  const stocks=keepLatestRows(previous?.stocks,data.stocks).filter(row=>requested.has(row.id));
  const incomplete=[];
  if(data.rows.length<NSE_DASHBOARD_INDICES.length)incomplete.push('indices');
  if(data.stocks.length<requested.size)incomplete.push('watchlist');
  if(!data.breadth)incomplete.push('breadth');
  if(!data.movers?.gainers||!data.movers?.losers)incomplete.push('movers');
  return {incomplete,data:{...data,rows,stocks,
    breadth:keepLatestActivity(previous?.breadth,data.breadth),movers:keepLatestActivity(previous?.movers,data.movers)}};
}

export function useNseRequest(lookup,query){
  const [result,setResult]=useState(null);
  const scope=query?`${query.kind}:${query.indexId??query.symbol??''}`:null;
  useEffect(()=>{
    if(!query)return;
    const request=new AbortController();
    async function load(){
      try{
        const data=await lookup(query,request.signal);
        if(request.signal.aborted)return;
        const hasData=query.kind==='valuation'?data?.valuation:
          data?.rows?.length||query.kind==='market'&&(data?.stocks?.length||data?.breadth||data?.movers);
        if(!hasData)throw new Error(query.kind==='stock'?'No verified quote for this symbol.':'No dated NSE observations available.');
        setResult(previous=>({query,scope,...combineResult(previous?.scope===scope?previous.data:null,data,query)}));
      }catch(error){
        if(!request.signal.aborted)setResult(previous=>({
          query,scope,data:previous?.scope===scope?previous.data:null,error:error.message,
        }));
      }
    }
    load();
    return()=>request.abort();
  },[lookup,query,scope]);
  return {
    data:result?.scope===scope?result.data:null,
    pending:Boolean(query&&result?.query!==query),
    error:result?.query===query?result?.error:null,
    incomplete:result?.query===query?result?.incomplete:null,
  };
}

export function useNseDashboardFeed(lookup){
  const [query,setQuery]=useState(null);
  const {data,pending,error,incomplete}=useNseRequest(lookup,query);
  return {rows:data?.rows??EMPTY_QUOTES,stocks:data?.stocks??EMPTY_QUOTES,breadth:data?.breadth,movers:data?.movers,
    pending,error,incomplete,hasData:Boolean(data),hasSourceWarning:data?.hasSourceWarning,
    reset:()=>setQuery(null),
    refresh:symbols=>{if(!pending)setQuery({kind:'market',symbols});}};
}
