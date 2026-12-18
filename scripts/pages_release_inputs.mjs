// Deterministic release inputs, independent of unrelated commits and timestamps.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {SHARED_PUBLICATION_PATHS,normalizeSharedPublicationBase} from '../src/utils/sharedPublication.js';
import {inspectPublicText} from './public_release_identity.mjs';
import {isInsightPublicationPath} from '../src/utils/publicationPathRegistry.js';

const BUILD_PATHS=['src','public','config','scripts','netlify','cloudflare','docs','index.html','vite.config.js','package.json','package-lock.json','netlify.toml','.github/workflows/pages-web-deploy.yml'];
export function effectiveSharedRoot(value){
 const root=normalizeSharedPublicationBase(value);
 if(!root)return '';
 const exposure=inspectPublicText(root);
 return exposure.identity||exposure.credential||exposure.mapReference?'':root;
}
const independentPaths=new Set(SHARED_PUBLICATION_PATHS);
export function isIndependentlyDeliveredFile(path,{shared=true,insight=true}={}){
 if(!path.startsWith('public/'))return false;
 const file=path.slice(7);
 return (shared&&independentPaths.has(file))||(insight&&(file==='newsdata/insight_story_first/recovery-closure.json'||isInsightPublicationPath(file)));
}
export function releaseFingerprint({cwd=process.cwd(),env=process.env}={}){
 const effective={...env,VITE_INSIGHT_PUBLICATION_BASE_URL:effectiveSharedRoot(env.VITE_INSIGHT_PUBLICATION_BASE_URL),VITE_SHARED_PUBLICATION_BASE_URL:effectiveSharedRoot(env.VITE_SHARED_PUBLICATION_BASE_URL),VITE_SECTIONS_LIVE_RELAY_URL:effectiveSharedRoot(env.VITE_SECTIONS_LIVE_RELAY_URL).replace(/\/$/,'')};
 const shared=Boolean(effective.VITE_SHARED_PUBLICATION_BASE_URL),insight=Boolean(effective.VITE_INSIGHT_PUBLICATION_BASE_URL)||shared;
 const independent=env.PAGES_INDEPENDENT_DATA_DELIVERY==='true'&&(shared||insight);
 // Preserve current behavior unless explicitly enabled by the operator. Unknown
 // public assets (Market quotes, etc.) still invalidate the app release.
 let tree=execFileSync('git',['ls-tree',...(independent?['-r']:[]),'-z','HEAD','--',...BUILD_PATHS],{cwd,maxBuffer:32*1024*1024});
 if(independent)tree=Buffer.from(tree.toString('utf8').split('\0').filter(row=>row&&!isIndependentlyDeliveredFile(row.slice(row.indexOf('\t')+1),{shared,insight})).join('\0'));
 const settings=Object.entries(effective).filter(([k])=>k.startsWith('VITE_')&&k!=='VITE_BUILD_SHA').sort(([a],[b])=>a.localeCompare(b));
 return createHash('sha256').update(independent?'pages-release-independent-v1\0':'pages-release-v2\0').update(tree).update('\0').update(JSON.stringify(settings)).digest('hex');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const root=effectiveSharedRoot(process.env.VITE_SHARED_PUBLICATION_BASE_URL);
 const insight=effectiveSharedRoot(process.env.VITE_INSIGHT_PUBLICATION_BASE_URL);
 if(process.env.VITE_INSIGHT_PUBLICATION_BASE_URL&&!insight)console.error('::warning::Insight publication root is invalid or contains a prohibited public identity; using shared or bundled publication.');
 if(process.env.VITE_SHARED_PUBLICATION_BASE_URL&&!root)
   console.error('::warning::Shared publication root is invalid or contains a prohibited public identity; continuing with existing local publication.');
 // Forward exactly the normalized setting fingerprinted here to later build steps.
 if(process.env.GITHUB_ENV)appendFileSync(process.env.GITHUB_ENV,'VITE_INSIGHT_PUBLICATION_BASE_URL='+insight+'\nVITE_SHARED_PUBLICATION_BASE_URL='+root+'\nVITE_SECTIONS_LIVE_RELAY_URL='+effectiveSharedRoot(process.env.VITE_SECTIONS_LIVE_RELAY_URL).replace(/\/$/,'')+'\n');
 console.log(releaseFingerprint());
}
