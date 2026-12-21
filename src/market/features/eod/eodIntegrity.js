// Two independent byte scopes: transport and decoded source; normalized content
// is separately hashed. Legacy receipts cannot establish this chain retroactively.
import {buildSessionIndex,payloadChecksum} from './eodIndex.js';
export async function sha256Bytes(bytes){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function sealCanonicalSession(session){
  const bytes=new TextEncoder().encode(JSON.stringify(session.rows));
  const {state}=buildSessionIndex(session);
  return {...session,canonicalSha256:await sha256Bytes(bytes),canonicalChecksum:payloadChecksum(session.rows),
    canonicalBucketChecksums:state.checksums,canonicalBucketCounts:state.counts};
}
function integrityError(message){return Object.assign(new Error(message),{canonicalIntegrity:true});}
export function assertCanonicalShape(session,receipt){
  if(!session||!receipt||session.id!==receipt.id||session.digest!==receipt.digest||session.accepted!==receipt.accepted||
      !Array.isArray(session.rows)||session.rows.length!==receipt.accepted||
      session.venue!==receipt.venue||session.date!==receipt.date||
      ['profile','archiveDigest','archiveBytes','decodedBytes','fileName','inner'].some(k=>session[k]!==receipt[k])||
      session.rows.some(row=>row.date!==receipt.date||!row.key?.startsWith(receipt.venue+':')))
    throw integrityError('Local receipt and canonical session disagree: '+receipt?.id);
  if(receipt.canonicalSha256&&(session.canonicalSha256!==receipt.canonicalSha256||
      session.canonicalChecksum!==receipt.canonicalChecksum||payloadChecksum(session.rows)!==receipt.canonicalChecksum))
    throw integrityError('Canonical content integrity failed: '+receipt.id+' — reimport the authorized original');
}
export async function verifyCanonicalSession(session,receipt){
  assertCanonicalShape(session,receipt);
  if(receipt.canonicalSha256&&await sha256Bytes(new TextEncoder().encode(JSON.stringify(session.rows)))!==receipt.canonicalSha256)
    throw integrityError('Canonical SHA-256 verification failed: '+receipt.id);
  return !!receipt.canonicalSha256;
}
