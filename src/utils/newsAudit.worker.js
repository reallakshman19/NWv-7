import {computeAudit} from './newsAuditCore.js';
self.onmessage=({data})=>{
 try{self.postMessage({result:computeAudit(data.newsData,data.settings,data.history,data.referenceMs)});}
 catch(error){self.postMessage({error:error?.message||String(error)});}
};
