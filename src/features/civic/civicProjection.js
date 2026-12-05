// Compatibility at the view boundary only. Never mutates legacy datasets.
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const canonical=s=>{try{const u=new URL(s);u.hash='';for(const k of [...u.searchParams.keys()])if(/^utm_|^(oc|gclid|fbclid)$/i.test(k))u.searchParams.delete(k);return u.href;}catch{return '';}};
const scope=r=>norm(r.city||r.locationCanonical||r.location);
const legacyKind=r=>{
 const t=norm(r.title+' '+(r.description||r.summary||''));
 if(r.category==='weather_alerts')return 'weather';
 if(/\b(?:road|roads|traffic|vehicle|junction)\b/.test(t))return 'road';
 if(/\b(?:power|electricity|electric)\b/.test(t))return 'power';
 if(/\bwater\b/.test(t))return 'water';
 if(/\b(?:bus|metro|train|airport|flight)\b/.test(t))return 'transport';
 return null;
};
function same(a,b){
 if(scope(a)&&scope(b)&&scope(a)!==scope(b))return false;
 if(a.id===b.id||a.sourceOccurrenceId&&(a.sourceOccurrenceId===b.occurrenceId||a.sourceOccurrenceId===b.id))return true;
 const ak=a.kind||legacyKind(a),bk=b.kind||legacyKind(b);
 if(ak&&bk&&ak!==bk)return false;
 const aUrls=[a.url,a.link,...(Array.isArray(a.sources)?a.sources.map(s=>typeof s==='object'?s.url:null):[])].map(canonical).filter(Boolean);
 const bUrls=[b.url,b.link].map(canonical).filter(Boolean);
 if(aUrls.some(u=>bUrls.includes(u))&&!a.sourceOccurrenceId&&!b.sourceOccurrenceId&&!b.occurrenceId)return true;
 const at=norm(a.title),bt=norm(b.title);
 if(at&&at===bt){
  const start=a.impactWindows?.[0]?.startAt||a.eventStartAt,other=b.impactWindows?.[0]?.startAt||b.eventStartAt;
  if(!start||!other)return true;
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:a.timezone||b.timezone||'UTC'});
  return day.format(start)===day.format(other);
 }
 return false;
}
export function civicViews(items,legacyCivics,legacyAlerts,categories={}){
 const v2=items.filter(r=>r.kind==='weather'?categories.weather_alerts!==false:categories.civic!==false||categories.alerts!==false);
 const combine=(preferred,legacy)=>[...preferred,...legacy.filter(r=>!preferred.some(p=>same(p,r)))];
 const civics=combine(v2.filter(r=>r.kind!=='weather'&&categories.civic!==false),categories.civic===false?[]:legacyCivics);
 // Keep routine scheduled civic notices in Alerts as in the existing app.
 const alerts=combine(v2,legacyAlerts);
 return {civics,alerts};
}
export function civicStatus(row,now){
 if(row.status==='resolved')return /cancel(?:led|ed)/i.test(row.title)?'Cancelled':'Resolved / lifted';
 if(row.status==='postponed')return 'Postponed · new schedule not stated';
 const windows=row.impactWindows||[];
 if(!windows.length)return 'Timing not stated';
 if(windows.some(w=>w.startAt<=now&&now<w.endAt))return windows.some(w=>w.precision==='time'&&w.startAt<=now&&now<w.endAt)?'Active':'Scheduled today';
 if(windows.some(w=>w.startAt>now))return 'Upcoming';
 return 'Schedule ended';
}
