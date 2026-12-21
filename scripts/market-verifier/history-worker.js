import {decodeBhavcopyFile} from '../../src/market/features/eod/bhavcopyZip.js';
import {parseEodSession} from '../../src/market/features/eod/eodSession.js';
import {commitSession,historyIndexStatus,querySeries,querySeriesScan} from '../../src/market/features/eod/eodStore.js';

self.onmessage=async ({data})=>{
  const {kind}=data;
  try{
    let result;
    if(kind==='ingest'){
      const source=await decodeBhavcopyFile(data.file);
      const {receipt,state,indexState}=await commitSession(parseEodSession(source,{venue:data.venue,today:data.cutoff}));
      result={receipt,state,indexState};
    }else if(kind==='status'){
      result=await historyIndexStatus();
    }else if(kind==='query'){
      const started=performance.now();
      const series=data.arm==='indexed'?await querySeries(data.key,{requireIndex:true}):await querySeriesScan(data.key);
      result={workerMs:performance.now()-started,series};
    }else throw new Error('Unknown benchmark worker request');
    self.postMessage({ok:true,result});
  }catch{
    self.postMessage({ok:false,error:kind==='query'?'BENCHMARK_QUERY_OR_INDEX_FAILED':'BENCHMARK_ARCHIVE_OPERATION_FAILED'});
  }
};
