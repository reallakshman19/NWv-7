import { normalizeEquityHistory } from './historyQuality.js';
import { computeResearchIndicators } from './researchIndicators.js';
self.onmessage=({data})=>{
  try {self.postMessage({ok:true,result:data.kind==='import'?normalizeEquityHistory(data.csv,data.options):computeResearchIndicators(data.bars,data.settings)});}
  catch(error){self.postMessage({ok:false,error:error.message});}
};
