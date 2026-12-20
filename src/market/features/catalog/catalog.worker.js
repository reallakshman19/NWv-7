import { acquireDirectoryPage } from './catalogAcquisition.js';
import { normalizeEquityCsv, normalizeAmfiDirectory, normalizeFundDirectory } from './instrumentMaster.js';
self.onmessage=async ({data})=>{
  try {
    const result=data.kind==='page'
      ? await acquireDirectoryPage(data.offset,data.limit,data.timeoutMs)
      : {batch:(data.venue==='MFapi'?normalizeFundDirectory(JSON.parse(data.csv),data.checkedAt):data.venue==='AMFI'?normalizeAmfiDirectory(data.csv,data.checkedAt,data.fileName):normalizeEquityCsv(data.csv,data.venue,data.checkedAt,data.fileName)),
        receipt:{kind:'import',venue:data.venue,fileName:data.fileName,checkedAt:data.checkedAt}};
    self.postMessage({result});
  } catch(error) {
    self.postMessage({error:error.message,status:error.status,retryAfter:error.retryAfter});
  }
};
