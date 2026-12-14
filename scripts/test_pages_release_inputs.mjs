import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {effectiveSharedRoot,releaseFingerprint} from './pages_release_inputs.mjs';

function corpus(t){
 const cwd=mkdtempSync(join(tmpdir(),'pages-release-inputs-'));
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',args,{cwd,stdio:'ignore'});
 git('init','-q');git('config','user.name','Release test');git('config','user.email','release@example.test');
 const commit=(file,bytes)=>{
   const full=join(cwd,file);mkdirSync(join(full,'..'),{recursive:true});writeFileSync(full,bytes);
   git('add','--',file);git('commit','-qm',file);
 };
 commit('public/data/weather_snapshot.json','{"fetchedAt":1}');
 commit('src/main.js','export const version=1;');
 return {cwd,commit};
}
test('C1: configuration-only activation, endpoint replacement and rollback change release fingerprint',t=>{
 const {cwd}=corpus(t),base={VITE_SECTIONS_AUTHORITY:'github'};
 const digest=env=>releaseFingerprint({cwd,env});
 const local=digest(base),shared=digest({...base,VITE_SHARED_PUBLICATION_BASE_URL:'https://public.example/feed'});
 assert.notEqual(local,shared);
 assert.notEqual(shared,digest({...base,VITE_SHARED_PUBLICATION_BASE_URL:'https://public.example/feed2/'}));
 assert.equal(local,digest({...base,VITE_SHARED_PUBLICATION_BASE_URL:''}));
 assert.equal(shared,digest({...base,VITE_SHARED_PUBLICATION_BASE_URL:'https://public.example/feed/'}));
});
test('C2: source-only and dataset-only commits each invalidate a release',t=>{
 const {cwd,commit}=corpus(t);const digest=()=>releaseFingerprint({cwd,env:{}});
 const a=digest();commit('src/main.js','export const version=2;');const b=digest();assert.notEqual(a,b);
 commit('public/data/weather_snapshot.json','{"fetchedAt":2}');assert.notEqual(b,digest());
});
test('C3: unsafe roots warn and resolve to local, without weakening public identity rules',t=>{
 const {cwd}=corpus(t);const local=releaseFingerprint({cwd,env:{}});
 const former=['real','lakshman','19'].join('');
 for(const root of ['http://public.example/','https://user:pass@public.example/','https://public.example/?token=x','https://'+former+'.github.io/']){
   assert.equal(effectiveSharedRoot(root),'');
   assert.equal(releaseFingerprint({cwd,env:{VITE_SHARED_PUBLICATION_BASE_URL:root}}),local);
 }
});
test('G1: unrelated work reports, runner environment and revision metadata do not cause rebuilds',t=>{
 const {cwd,commit}=corpus(t);const before=releaseFingerprint({cwd,env:{}});
 commit('agents/PR_workreport.md','status only');
 assert.equal(releaseFingerprint({cwd,env:{GITHUB_SHA:'changed',VITE_BUILD_SHA:'ignored',RUNNER_TEMP:'/tmp/new'}}),before);
});
test('G2: deterministic settings ordering; existing workflow forwards effective root',t=>{
 const {cwd}=corpus(t);
 assert.equal(releaseFingerprint({cwd,env:{VITE_A:'1',VITE_B:'2'}}),releaseFingerprint({cwd,env:{VITE_B:'2',VITE_A:'1'}}));
 const yaml=readFileSync(new URL('../.github/workflows/pages-web-deploy.yml',import.meta.url),'utf8');
 assert.match(yaml,/VITE_SHARED_PUBLICATION_BASE_URL: \$\{\{ vars\.VITE_SHARED_PUBLICATION_BASE_URL \}\}/);
 assert.match(yaml,/input=\$\(node scripts\/pages_release_inputs\.mjs\)/);
 assert.match(yaml,/pages_data_release\.mjs needs "\$url" "\$input"/);
});

test('independent release digest ignores exactly migrated data and still notices code and unmigrated assets',t=>{
 const {cwd,commit}=corpus(t),env={PAGES_INDEPENDENT_DATA_DELIVERY:'true',VITE_SHARED_PUBLICATION_BASE_URL:'https://public.example/feed/'};
 const digest=()=>releaseFingerprint({cwd,env}),before=digest();
 commit('public/data/weather_snapshot.json','{"fetchedAt":2}');assert.equal(digest(),before);
 commit('public/newsdata/insight_story_first/detail-'+'a'.repeat(64)+'.json','{}');assert.equal(digest(),before);
 commit('public/data/market_snapshot.json','{}');const market=digest();assert.notEqual(market,before);
 commit('src/main.js','export const version=3;');assert.notEqual(digest(),market);
});
test('independent delivery without configured public root retains ordinary release semantics',t=>{
 const {cwd,commit}=corpus(t),env={PAGES_INDEPENDENT_DATA_DELIVERY:'true'};
 const before=releaseFingerprint({cwd,env});commit('public/data/weather_snapshot.json','{"fetchedAt":2}');
 assert.notEqual(releaseFingerprint({cwd,env}),before);
});
