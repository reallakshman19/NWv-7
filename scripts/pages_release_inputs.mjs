// Deterministic release inputs, independent of unrelated commits and timestamps.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {normalizeSharedPublicationBase} from '../src/utils/sharedPublication.js';
import {inspectPublicText} from './public_release_identity.mjs';

const BUILD_PATHS=['src','public','config','scripts','netlify','cloudflare','docs','index.html','vite.config.js','package.json','package-lock.json','netlify.toml','.github/workflows/pages-web-deploy.yml'];
export function effectiveSharedRoot(value){
 const root=normalizeSharedPublicationBase(value);
 if(!root)return '';
 const exposure=inspectPublicText(root);
 return exposure.identity||exposure.credential||exposure.mapReference?'':root;
}
export function releaseFingerprint({cwd=process.cwd(),env=process.env}={}){
 const tree=execFileSync('git',['ls-tree','-z','HEAD','--',...BUILD_PATHS],{cwd,maxBuffer:8*1024*1024});
 const effective={...env,VITE_SHARED_PUBLICATION_BASE_URL:effectiveSharedRoot(env.VITE_SHARED_PUBLICATION_BASE_URL)};
 const settings=Object.entries(effective).filter(([k])=>k.startsWith('VITE_')&&k!=='VITE_BUILD_SHA').sort(([a],[b])=>a.localeCompare(b));
 return createHash('sha256').update('pages-release-v2\0').update(tree).update('\0').update(JSON.stringify(settings)).digest('hex');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const root=effectiveSharedRoot(process.env.VITE_SHARED_PUBLICATION_BASE_URL);
 if(process.env.VITE_SHARED_PUBLICATION_BASE_URL&&!root)
   console.error('::warning::Shared publication root is invalid or contains a prohibited public identity; continuing with existing local publication.');
 // Forward exactly the normalized setting fingerprinted here to later build steps.
 if(process.env.GITHUB_ENV)appendFileSync(process.env.GITHUB_ENV,'VITE_SHARED_PUBLICATION_BASE_URL='+root+'\n');
 console.log(releaseFingerprint());
}
