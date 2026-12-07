// Session-configurable advisory worker policy. Production never consults this
// policy for permission to execute. Limits refer to diagnostic work only.
export const WORKER_PROFILES=Object.freeze(['conservative','balanced']);
export const WORKER_LIMITS=Object.freeze({maxMs:[1,10],cooldownMs:[60,2000],maxOperations:[1,24],busyBatch:[1,24],busyIntervalMs:[100,1000],recoverySamples:[4,32],publicationBatch:[1,64],publicationIntervalMs:[15000,300000]});
export function normalizeWorkerOverrides(raw={}){const values={},invalid=[];for(const [key,[min,max]] of Object.entries(WORKER_LIMITS)){if(raw[key]==null||raw[key]==='')continue;const n=Number(raw[key]);if(!Number.isInteger(n)||n<min||n>max){invalid.push(key);continue;}values[key]=n;}return {values,invalid};}
export function resolveSmartPolicy({mobile=false,profile='balanced',overrides={},revision=0}={}){
 const conservative=profile==='conservative';
 const {values,invalid}=normalizeWorkerOverrides(overrides);const defaults={profile:conservative?'conservative':'balanced',mobile:!!mobile,
  initialMs:mobile?2:conservative?3:5,maxMs:mobile?(conservative?2:4):(conservative?4:8),
  minMs:1,cooldownMs:mobile?(conservative?200:120):(conservative?120:60),
  maxOperations:mobile?4:12,busyBatch:mobile?8:16,busyIntervalMs:mobile?150:100,
  recoverySamples:8,publicationBatch:32,publicationIntervalMs:30000,version:'smart-worker-2'};
 const effective={...defaults,...values,revision,invalid};effective.initialMs=Math.min(defaults.initialMs,effective.maxMs);return Object.freeze(effective);
}
export function createAdaptiveBudget({mobile=false,profile='balanced',overrides={},revision=0}={}){
 let policy=resolveSmartPolicy({mobile,profile,overrides,revision}),budget=policy.initialMs,level=0,streak=0,lastFeedback=null;
 const counts={grants:0,overruns:0,pressure:0,lockMisses:0,undersized:0};
 function constrain(){budget=Math.max(policy.minMs,Math.min(policy.maxMs,budget));}
 function pressure(){counts.pressure++;level=Math.min(4,level+1);budget=Math.max(1,Math.floor(budget/2));streak=0;}
 function feedback(sample){
   if(!sample||!Number.isSafeInteger(sample.id)||sample.id===lastFeedback)return;
   lastFeedback=sample.id;
   if(sample.lockMiss){counts.lockMisses++;pressure();return;}
   // Network latency and asynchronous transactions are not CPU usage.
   // Conservatively throttle only synchronous diagnostic slice wall time.
   if(!sample.sync||!Number.isFinite(sample.elapsedMs)||!Number.isFinite(sample.budgetMs))return;
   if(sample.elapsedMs>sample.budgetMs+1){counts.overruns++;pressure();return;}
   if(sample.elapsedMs<=sample.budgetMs&&++streak>=policy.recoverySamples){
     streak=0;level=Math.max(0,level-1);budget++;constrain();
   }
 }
 function grant(available,confirmed=true){
   if(!Number.isFinite(available)||available<1){counts.undersized++;return null;}
   const budgetMs=Math.min(budget,available,confirmed?policy.maxMs:1);
   counts.grants++;return {budgetMs,maxOperations:Math.max(1,Math.min(policy.maxOperations,Math.floor(policy.maxOperations*budgetMs/policy.initialMs)))};
 }
 function configure(profile,overrides={},revision=0){if(!WORKER_PROFILES.includes(profile))return false;policy=resolveSmartPolicy({mobile,profile,overrides,revision});budget=Math.min(budget,policy.initialMs);streak=0;constrain();return true;}
 function setProfile(profile){return profile!==policy.profile&&configure(profile);}
 return {grant,feedback,pressure,setProfile,configure,cooldown:()=>policy.cooldownMs*2**level,snapshot:()=>({...policy,budgetMs:budget,effectiveCooldownMs:policy.cooldownMs*2**level,...counts})};
}
