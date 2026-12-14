// Real GitHub read-only rehearsal of the isolated Worker's production decision path.
// No scheduled trigger, dispatch, data publication or Cloudflare deployment.
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {supervise} from '../cloudflare/freshness-relay/src/recovery.mjs';
// GitHub Actions reserves GITHUB_REF; choose the rehearsal target explicitly.
const env={...process.env,GITHUB_REF:process.env.RECOVERY_TARGET_REF};
const started=performance.now();
const rows=await supervise(env,Date.now(),{apply:false});
const result={scope:'actual GitHub API and pinned producer files; read-only Node execution, not deployed Cloudflare CPU',at:new Date().toISOString(),wallMs:performance.now()-started,rows};
if(rows.some(row=>row.requested===true||row.outcome==='dispatch_requested'))throw Error('Unexpected dispatch receipt');
await mkdir('artifacts/freshness-relay',{recursive:true});
await writeFile('artifacts/freshness-relay/recovery-rehearsal.json',JSON.stringify(result,null,2));
console.log('RECOVERY_REHEARSAL '+JSON.stringify(result));
if(rows.some(row=>row.outcome==='unavailable'))console.warn('Recovery inputs unavailable; inspect individual receipts.');
