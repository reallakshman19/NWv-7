// Benchmark contract: classify observations separately from candidate failures.
// Keep the actual sample instant; select local time with a fixed-offset zone
// so publication freshness is unchanged by the daytime/urgent scenario.
export function fixtureTimezone(referenceMs,targetHour=12){
 if(!Number.isFinite(referenceMs)||!Number.isInteger(targetHour)||targetHour<0||targetHour>23)throw Error('Invalid fixture clock');
 const offset=((targetHour-new Date(referenceMs).getUTCHours()+35)%24)-11;
 return offset===0?'Etc/UTC':'Etc/GMT'+(offset>0?'-':'+')+Math.abs(offset);
}
export function numericMedian(values){
 const s=values.filter(Number.isFinite).sort((a,b)=>a-b);
 if(!s.length)return null;
 const mid=Math.floor(s.length/2);
 return s.length%2?s[mid]:(s[mid-1]+s[mid])/2;
}
const key=x=>[x.viewport.width,x.rep,x.mode].join(':');
export function assessComparison(results,expectedSamples){
 const expected=new Set(expectedSamples.map(key)),seen=new Set(),duplicates=[],unexpected=[];
 for(const row of results){
  const id=key(row);
  if(seen.has(id))duplicates.push(id);
  if(!expected.has(id))unexpected.push(id);
  seen.add(id);
 }
 const missing=[...expected].filter(id=>!seen.has(id));
 const failed=x=>Boolean(x.startupFailure||x.nav.some(n=>!n.ok)||x.errors.length);
 const baseline=results.filter(x=>x.mode==='baseline'&&failed(x)).map(x=>({viewport:x.viewport,rep:x.rep,errors:x.errors}));
 const candidate=results.filter(x=>x.mode!=='baseline'&&failed(x)).map(x=>({mode:x.mode,viewport:x.viewport,rep:x.rep,errors:x.errors}));
 const invalid=missing.length>0||duplicates.length>0||unexpected.length>0;
 const status=invalid?'incomplete-or-invalid':candidate.length?'candidate-failure':baseline.length?'inconclusive-baseline':'complete-no-observed-failures';
 return {status,exitCode:invalid||candidate.length?1:0,missing,duplicates,unexpected,failures:{baseline,candidate}};
}
