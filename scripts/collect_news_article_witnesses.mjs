// Separate acquisition command. Supply already-projected, exact source
// revisions plus an explicitly reviewed list of HTTPS publisher hostnames.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {captureArticleWitnesses} from './news-intelligence/article-witness-capture.mjs';

const [targetsPath,hostsPath,outputPath,...options]=process.argv.slice(2);
const includeAttribution=options.length===1&&options[0]==='--include-attribution';
if(options.length&&!includeAttribution)throw Error('Unknown source witness option');
if(!targetsPath||!hostsPath||!outputPath)throw Error('usage: node scripts/collect_news_article_witnesses.mjs REPORTS_JSON APPROVED_HOSTS_JSON PRIVATE_OUTPUT_JSON [--include-attribution]');
const dst=resolve(outputPath),publicDir=resolve('public')+sep;
if(dst===resolve('public')||dst.startsWith(publicDir))throw Error('Article witnesses do not belong in public release data');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const reports=await read(targetsPath),allowedHosts=await read(hostsPath),{mentionPolicy:policy}=await read('config/news_intelligence.json');
const agencyAliases=includeAttribution?(await read('config/breaking_policy.json')).wireNames:null;
const result=await captureArticleWitnesses({reports,allowedHosts,policy,agencyAliases});
await writeFile(dst,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
const totals={};for(const d of result.diagnostics)totals[d.status]=(totals[d.status]??0)+1;
console.log(JSON.stringify({targets:reports.length,...totals}));
