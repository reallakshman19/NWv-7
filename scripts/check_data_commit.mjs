// Applies the site build's own release checks to the files of one data commit.
// Reads NUL-separated changed paths from stdin; run it in the checkout root.
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {auditMarketPublicationRoot} from './check_market_publication_assets.mjs';
import {inspectPublicText} from './public_release_identity.mjs';

export async function checkDataCommit(paths,root=process.cwd()){
 const issues=[];
 for(const area of ['public','docs']){
   const names=paths.filter(p=>p.startsWith(area+'/data/')).map(p=>p.slice(area.length+6));
   if(!names.length)continue;
   // Only this commit's files: an older fault elsewhere must not block it too.
   for(const error of auditMarketPublicationRoot(join(root,area)).errors)
     if(names.some(name=>error.split(':').includes(name)))issues.push(area+'/data: '+error);
 }
 for(const path of paths){
   if(!path.startsWith('public/')||!existsSync(join(root,path)))continue;
   const named=inspectPublicText(path.slice(7));
   if(named.identity){issues.push('Private identifier in a file name');continue;}
   // The build leaves these two kinds out of the site.
   if(/\.(?:md|map)$/i.test(path)||path==='public/newsdata/sections_cloudflare_manifest.json')continue;
   const text=await readFile(join(root,path),'utf8'),found=inspectPublicText(text);
   if(found.identity)issues.push('Private identity in '+path);
   if(found.mapReference)issues.push('Source map reference in '+path);
   if(found.credential)issues.push('Credential pattern in '+path);
   if(/\.json$/i.test(path)){try{JSON.parse(text);}catch{issues.push('Not valid JSON: '+path);}}
 }
 return issues;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 let input='';for await(const chunk of process.stdin)input+=chunk;
 const issues=await checkDataCommit(input.split('\0').filter(Boolean));
 for(const issue of issues)console.error('::error::Not published. '+issue);
 if(issues.length)process.exitCode=3;
}
