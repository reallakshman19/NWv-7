import { normalizeEquityCsv,normalizeAmfiDirectory,normalizeFundDirectory } from './instrumentMaster.js';
import { normalizeNseChanges,normalizeObservedListingRows } from './listingChanges.js';
export function normalizeCatalogueImport(data){
 const batch=data.kind==='observed'?normalizeObservedListingRows(data.rows,data.checkedAt,data.fileName):
  data.venue==='NSE changes'?normalizeNseChanges(data.csv,data.checkedAt,data.fileName):
  data.venue==='MFapi'?normalizeFundDirectory(JSON.parse(data.csv),data.checkedAt):
  data.venue==='AMFI'?normalizeAmfiDirectory(data.csv,data.checkedAt,data.fileName):
  normalizeEquityCsv(data.csv,data.venue,data.checkedAt,data.fileName);
 const profile=data.kind==='observed'&&batch.records.every(r=>r.venue===data.venue)?data.venue+'_OBSERVED':
  data.venue==='AMFI'?'AMFI_NAVALL':data.venue==='MFapi'?'MFAPI_FILE':batch.profile;
 return {batch,receipt:{kind:'import',venue:data.venue,fileName:data.fileName,checkedAt:data.checkedAt,profile,reportDigest:data.kind==='observed'?data.reportDigest??null:null}};
}

// Digest of the exact decoded text passed to the parser, not proof of origin.
// Report imports are identified separately by their canonical receipt digest.
export async function prepareCatalogueImport(data){
 const result=normalizeCatalogueImport(data);
 if(typeof data.csv==='string'&&globalThis.crypto?.subtle){
   try{const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.csv));result.receipt.textDigest=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');}
   catch{/* a digest failure is visible as unknown, never a false receipt */}
 }
 return result;
}
