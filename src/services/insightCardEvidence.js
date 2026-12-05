import { canonicalPublisherFamily, explicitWireOrigin, publisherEvidenceFamily } from '../insight/src/pipeline/publisherIdentity.ts';

const FACT_ROLES = new Set(['fact_update','official_response','cause_confirmed','investigation','legal_or_regulatory','accountability']);
const WIRE_LABELS = { reuters:'Reuters', ap:'Associated Press', pti:'PTI', ani:'ANI', afp:'AFP' };
const ids = value => [...new Set(Array.isArray(value) ? value.filter(id=>typeof id==='string'&&id.length) : [])];
const label = value => String(value||'').trim();

function safeLink(url) {
  try {
    const parsed = new URL(url);
    return ['https:','http:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password ? parsed.href : null;
  } catch { return null; }
}
function publicationTime(raw, now){
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  const n = typeof raw === 'number' || typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw);
  const ms = n < 1e10 ? n * 1000 : n;
  return Number.isFinite(ms) && ms > 0 && ms <= now + 300000 ? ms : null;
}
function attributedStory(story){
  const publisher=label(story.source||story.sourceGroup)||'Unknown publisher';
  const family=publisherEvidenceFamily(story);
  const wire=explicitWireOrigin(story);
  const republished=wire&&wire!==canonicalPublisherFamily(story);
  return {publisher,family,wireLabel:republished?(WIRE_LABELS[wire]||wire):null};
}

export function buildInsightCardEvidence(parent, storiesById, now=Date.now()){
  const get = id => storiesById instanceof Map ? storiesById.get(id) : storiesById?.[id];
  const hidden = new Set(ids(parent?.hiddenDuplicateIds));
  const childSet = new Set(ids(parent?.childStoryIds));
  const visible = ids([...ids(parent?.clusterStoryIds), ...childSet])
    .filter(id=>!hidden.has(id)).map(id=>({id,story:get(id)})).filter(({story})=>story);
  const reports = visible.map(({id,story})=>({id,...attributedStory(story)}));
  const reportById = new Map(reports.map(report=>[report.id,report]));
  const origins = new Map();
  for(const report of reports){
    if(!report.family)continue;
    const entry=origins.get(report.family)||{family:report.family,label:report.wireLabel||report.publisher,count:0};
    entry.count++;
    origins.set(report.family,entry);
  }
  const first = publicationTime(parent?.firstSeenAt,now);
  const candidate = first===null ? null : visible.filter(({id})=>childSet.has(id)).flatMap(({id,story})=>{
    const report=reportById.get(id);
    const publishedAt=publicationTime(story.publishedAt,now);
    const url=safeLink(story.canonicalUrl)||safeLink(story.url);
    if(!report.family || publishedAt===null || publishedAt<=first || !url || !label(story.title))return [];
    if(/unknown|inferred|estimated/i.test(label(story.timestampConfidence)))return [];
    if(story.canonicalTextHash&&visible.some(other=>other.id!==id&&
      other.story.canonicalTextHash===story.canonicalTextHash&&
      (publicationTime(other.story.publishedAt,now)||Infinity)<publishedAt))return [];
    const correction=story.correctionMarker===true||story.angle==='correction';
    const delta=story.informationDelta;
    const addsFacts=Number(delta?.deltaScore)>0&&
      [delta?.newNumbers,delta?.newEntities].some(parts=>Array.isArray(parts)&&parts.some(part=>typeof part==='string'&&part.trim()));
    if(!correction&&(!FACT_ROLES.has(story.evolutionRole)||!addsFacts))return [];
    return [{id,publishedAt,url,title:label(story.title),source:report.wireLabel||report.publisher,correction}];
  }).sort((a,b)=>b.publishedAt-a.publishedAt||Number(b.correction)-Number(a.correction)||a.id.localeCompare(b.id))[0];
  return {
    reportCount:reports.length, origins:[...origins.values()], unattributedCount:reports.filter(r=>!r.family).length,
    hiddenRepeatCount:hidden.size, reportById, update:candidate||null,
  };
}
