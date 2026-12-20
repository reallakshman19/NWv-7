// Original-byte retention is local and opt-in. A listed copy is not proof of
// integrity; export checks the digest and independent receipt before release
// to the user's own device. Never reconstruct original bytes from rows.
import {sha256Bytes} from '../eod/eodIntegrity.js';
import {AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL} from './mfapiHistoryFile.js';
const SHA=/^[a-f0-9]{64}$/;
export function sameOriginalBytes(a,b){
  if(!(a instanceof Uint8Array)||!(b instanceof Uint8Array)||a.byteLength!==b.byteLength)return false;
  return a.every((v,i)=>v===b[i]);
}
export async function verifiedOriginalCopy(original,receipt,digest){
  if(!original||!receipt||!SHA.test(digest)||original.digest!==digest||receipt.digest!==digest||
      original.source!==receipt.source||![AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL].includes(receipt.source)||!(original.content instanceof Uint8Array)||
      original.content.byteLength!==receipt.bytes||typeof receipt.fileName!=='string'||!receipt.fileName||
      await sha256Bytes(original.content)!==digest)throw new Error('Original local copy missing or integrity failed; reimport the authorized original');
  return {fileName:receipt.fileName,source:receipt.source,digest,content:original.content};
}
