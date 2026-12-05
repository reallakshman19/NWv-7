const DAY=86400000;
const validDate=n=>Number.isFinite(n)&&Math.abs(n)<=8.64e15;
const updateTypes=new Set(['revised','reinstated','postponed','resolved']);
const isCivicId=id=>typeof id==='string'&&/^civic-[a-z0-9-]{1,96}$/i.test(id);
const cityKey=row=>typeof row?.cityId==='string'&&/^[a-z-]{1,40}$/.test(row.cityId)?row.cityId:'';

export function civicPlanIdentity(row){
 if(!row||row.isOffer||row.type!=='civic')return null;
 const city=cityKey(row);
 const ids=[row.id,...(Array.isArray(row.lineageIds)?row.lineageIds.slice(0,40):[])].filter(isCivicId);
 return city&&isCivicId(row.id)?{city,ids:[...new Set(ids)]}:null;
}
export function sameCivicPlanOccurrence(a,b){
 const x=civicPlanIdentity(a),y=civicPlanIdentity(b);
 return Boolean(x&&y&&x.city===y.city&&x.ids.some(id=>y.ids.includes(id)));
}
function sourceUrl(value){
 try{
  const u=new URL(value);
  return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;
 }catch{return null;}
}

// Public, bounded amendments only. No Planner records or other private data
// enter this projection or the publisher's snapshot.
export function civicUpdateRecords(previous,current,city,now){
 const out=new Map();
 for(const row of [...(Array.isArray(previous)?previous:[]),...(Array.isArray(current)?current:[])]){
  if(!row||row.cityId!==city.id||!isCivicId(row.id))continue;
  const change=row.status==='postponed'?'postponed':row.status==='resolved'?'resolved':row.updateKind;
  const updatedAt=row.updatedAt||(['postponed','resolved'].includes(change)?row.revisionAt||row.publishedAt||row.firstSeenAt:0);
  if(!updateTypes.has(change)||!Number.isFinite(updatedAt)||updatedAt<now-7*DAY||updatedAt>now+300000)continue;
  const url=sourceUrl(row.url);
  if(!url||typeof row.title!=='string'||!row.title.trim())continue;
  const impactWindows=['postponed','resolved'].includes(change)?[]:
   (Array.isArray(row.impactWindows)?row.impactWindows:[]).filter(w=>validDate(w?.startAt)&&validDate(w.endAt)&&w.endAt>w.startAt)
    .slice(0,16).map(w=>({startAt:w.startAt,endAt:w.endAt,precision:w.precision==='time'?'time':'day'}));
  const lineageIds=[...new Set([row.id,...(Array.isArray(row.lineageIds)?row.lineageIds.filter(isCivicId):[])])].slice(0,40);
  const existing=out.get(row.id);
  if(existing?.updatedAt>updatedAt)continue;
  out.set(row.id,{id:row.id,cityId:city.id,title:row.title.slice(0,260),url,
   ...(typeof row.source==='string'?{source:row.source.slice(0,130)}:{}),
   lineageIds,updatedAt,updateKind:change,timezone:city.timezone,impactWindows});
 }
 return [...out.values()].sort((a,b)=>b.updatedAt-a.updatedAt||a.id.localeCompare(b.id)).slice(0,64);
}
export function savedCivicCities(plan){
 return [...new Set(Object.values(plan||{}).flatMap(items=>Array.isArray(items)?
  items.map(row=>civicPlanIdentity(row)?.city).filter(Boolean):[]))].sort();
}
export function findCivicPlanUpdate(item,updates=[]){
 const raw=item?.raw||item;
 const identity=civicPlanIdentity(raw);
 if(!identity)return null;
 const matches=updates.filter(u=>u?.cityId===identity.city&&[u.id,...(Array.isArray(u.lineageIds)?u.lineageIds:[])].some(id=>identity.ids.includes(id)));
 // Ambiguous lineages must not turn an unrelated notice into a cancellation.
 if(matches.length!==1)return null;
 const [update]=matches;
 return update.updatedAt>(Number(raw.updatedAt)||0)?update:null;
}
