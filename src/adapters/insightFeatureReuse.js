// Reuse immutable text features from the existing publication result, not a second cache.
export function featureSignalKey(raw){
 return JSON.stringify([raw.sourceGroup,raw.source,raw.entities,raw.keywords,raw.eventVerbs,raw.numbers,raw.storySignals,raw.topicTokens,raw.angleHints]);
}
export function buildFeatureReuse(result){
 const rows=result?.storiesById instanceof Map?[...result.storiesById.values()]:Object.values(result?.storiesById||{});
 return rows.filter(row=>typeof row.normalizationSignalKey==='string'&&Array.isArray(row.embedding)&&row.embedding.length&&row.entities&&Array.isArray(row.keywords)&&Array.isArray(row.eventVerbs)&&Array.isArray(row.numbers)).map(row=>({id:row.id,title:row.title,summary:row.summary,signalKey:row.normalizationSignalKey,editorialEvidence:result?.editorialEvidenceById?.[row.id]||row.editorialEvidence,embedding:row.embedding,entities:row.entities,keywords:row.keywords,verbs:row.eventVerbs,numbers:row.numbers,topicTokens:row.storySignals?.topicTokens||[],angleHints:row.storySignals?.angleHints||[]}));
}
export function featureReuseIndex(rows=[]){return new Map(rows.map(row=>[row.id,row]));}
export function reusableFeatures(raw,index){
 const previous=index?.get(raw.id);
 return previous&&previous.title===raw.title&&previous.summary===raw.summary&&previous.signalKey===featureSignalKey(raw)?previous:null;
}
