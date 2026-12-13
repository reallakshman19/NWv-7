import {createHash} from 'node:crypto';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspectReaderEdition} from './reader-edition.mjs';
import {INSIGHT_RECOVERY_RECEIPT} from '../../src/services/insightRecoveryReceipt.js';
export async function buildInsightRecoveryReceipt(directory){
 const checked=await inspectReaderEdition(directory);
 if(checked.status!=='available')throw Error(checked.error||'reader closure unavailable');
 const files={};
 for(const [name,digest] of Object.entries(checked.files)){
  const bytes=await readFile(join(directory,name));
  if(createHash('sha256').update(bytes).digest('hex')!==digest)throw Error('Reader changed during closure verification: '+name);
  files[name]={blob:createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),size:bytes.length};
 }
 return {version:1,referenceMs:checked.manifest.referenceMs,files};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const directory=process.argv[2];
 if(!directory)throw Error('Supply reader publication directory');
 const receipt=await buildInsightRecoveryReceipt(directory);
 const target=join(directory,INSIGHT_RECOVERY_RECEIPT),temp=target+'.tmp';
 await writeFile(temp,JSON.stringify(receipt)+'\n');
 await rename(temp,target);
 console.log('INSIGHT_RECOVERY_CLOSURE '+JSON.stringify({referenceMs:receipt.referenceMs,files:Object.keys(receipt.files).length}));
}
