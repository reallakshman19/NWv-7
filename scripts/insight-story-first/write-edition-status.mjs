import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const root=process.argv[2]??'public/newsdata',store=process.argv[3]??'data/insight-story-first';
const get=async p=>{try{return await readFile(p)}catch{return null}};
const json=b=>{try{return JSON.parse(b)}catch{return null}};
const [native,main,ledger,bytes]=await Promise.all([get(join(root,'insight_latest.json')),get(join(root,'sections_latest.json')),get(join(store,'manifest.json')),get(join(root,'insight_story_first','manifest.json'))]);
const manifest=json(bytes),checkedAt=Date.now();
const clock=t=>Number.isFinite(t)&&t>0&&t<=checkedAt?t:null;
const status={version:1,checkedAt,attemptedAt:clock(Number(process.env.INSIGHT_ATTEMPTED_AT)),acquisitionOutcome:process.env.NATIVE_ACQUISITION_OUTCOME??'unknown',
 projectionOutcome:process.env.STORY_FIRST_READER_OUTCOME??'unknown',
 nativeAcquiredAt:clock(json(native)?.fetchedAt),mainAcquiredAt:clock(json(main)?.fetchedAt),
 ledgerReferenceMs:clock(json(ledger)?.referenceMs),manifestReferenceMs:clock(manifest?.referenceMs),
 decisionAt:clock(manifest?.editionIntegrity?.decisionAt),manifestSha256:bytes?createHash('sha256').update(bytes).digest('hex'):null};
await mkdir(join(root,'insight_story_first'),{recursive:true});
const path=join(root,'insight_story_first','status.json');
await writeFile(path+'.tmp',JSON.stringify(status));await rename(path+'.tmp',path);
console.log('INSIGHT_EDITION_STATUS',JSON.stringify(status));
