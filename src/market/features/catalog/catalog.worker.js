import { acquireDirectoryPage } from './catalogAcquisition.js';
import { prepareCatalogueImport } from './catalogImport.js';
self.onmessage=async ({data})=>{
  try {
    const result=data.kind==='page'
      ? await acquireDirectoryPage(data.offset,data.limit,data.timeoutMs)
      : await prepareCatalogueImport(data);
    self.postMessage({result});
  } catch(error) {
    self.postMessage({error:error.message,status:error.status,retryAfter:error.retryAfter});
  }
};
