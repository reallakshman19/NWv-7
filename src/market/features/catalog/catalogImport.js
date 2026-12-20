import { normalizeEquityCsv,normalizeAmfiDirectory,normalizeFundDirectory } from './instrumentMaster.js';
import { normalizeNseChanges,normalizeObservedListingRows } from './listingChanges.js';
export function normalizeCatalogueImport(data){
 const batch=data.kind==='observed'?normalizeObservedListingRows(data.rows,data.checkedAt,data.fileName):
  data.venue==='NSE changes'?normalizeNseChanges(data.csv,data.checkedAt,data.fileName):
  data.venue==='MFapi'?normalizeFundDirectory(JSON.parse(data.csv),data.checkedAt):
  data.venue==='AMFI'?normalizeAmfiDirectory(data.csv,data.checkedAt,data.fileName):
  normalizeEquityCsv(data.csv,data.venue,data.checkedAt,data.fileName);
 return {batch,receipt:{kind:'import',venue:data.venue,fileName:data.fileName,checkedAt:data.checkedAt}};
}
