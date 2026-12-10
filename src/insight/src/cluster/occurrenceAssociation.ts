import type { InsightStory, InsightConfig } from "../types";
import { eventSimilarity, applyClusterOverrides, type ClusterComparisonContext } from "../dedup/dedup";
import { compareTopicFeatures, hasSharedNamedEventSignature, getStoryTopicTokens } from "./topicCohesion";
import { hasConflictingEventIdentity, explicitEventId, referencedObject, namedHazardIdentities } from "./eventOccurrenceIdentity";
import { sameBreakingEvent, BREAKING_POLICY } from "../../../services/breakingNewsIntelligence.js";

export type OccurrenceRelation = "same" | "possible" | "related" | "distinct" | "uncertain";
export interface OccurrenceComparison { relation: OccurrenceRelation; score: number; reason: string; raw: number }
const lower = (values: string[]) => new Set(values.map(value => value.toLowerCase()));
const overlaps = (a: string[], b: string[]) => { const keys = lower(a); return b.some(value => keys.has(value.toLowerCase())); };
const strings=(value:unknown):string[]=>Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"&&!!item.trim()):[];
const entityKinds=["people","orgs","places","products","symbols"] as const;
const subject = (story: InsightStory) => [...strings(story.entities?.people), ...strings(story.entities?.orgs), ...strings(story.entities?.products)];
const titleWords = (story: InsightStory) => String(story.title || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const aliases = BREAKING_POLICY.eventAliases as Record<string,string>;

// The index is a conservative prefilter, not a replacement for pair evidence.
// With no shared keys all non-embedding/non-time/non-category score terms are
// zero (upper bound .24+.09+.05=.38). Every positive identity rule below needs
// a shared explicit key, name, topic token or title word (including aliases).
export function occurrenceKeys(story: InsightStory): Set<string> {
  const words=titleWords(story);
  return new Set([
    ...getStoryTopicTokens(story).map(value=>"topic:"+value),
    ...words.flatMap(word=>["word:"+word,"alias:"+(aliases[word]||word)]),
    ...entityKinds.flatMap(kind=>strings(story.entities?.[kind]).map(value=>kind+":"+value.toLowerCase())),
    ...subject(story).map(value=>"subject:"+value.toLowerCase()),
    ...strings(story.eventVerbs).map(value=>"verb:"+value.toLowerCase()),
    ...strings(story.numbers).map(value=>"number:"+value.toLowerCase()),
    ...namedHazardIdentities(story.title).map(value=>"hazard:"+value),
    ...(/\b(?:cyclone|hurricane|typhoon|storm)\b/i.test(story.title)?words.map(value=>"hazard:"+value):[]),
    ...(explicitEventId(story)?["event:"+explicitEventId(story)]:[]),
    ...(referencedObject(story)?["object:"+referencedObject(story)]:[]),
  ]);
}
export class OccurrenceCandidateIndex {
  private postings=new Map<string,Set<number>>();
  private keys=new WeakMap<InsightStory,Set<string>>();
  private features(story:InsightStory){let result=this.keys.get(story);if(!result){result=occurrenceKeys(story);this.keys.set(story,result);}return result;}
  add(index:number,story:InsightStory){
    for(const key of this.features(story)){let bucket=this.postings.get(key);if(!bucket){bucket=new Set();this.postings.set(key,bucket);}bucket.add(index);}
  }
  candidates(story:InsightStory,count:number,cfg:InsightConfig,exhaustive=false):number[]{
    if(exhaustive||cfg.POSSIBLE_EVENT_THRESHOLD<=.38||cfg.SAME_EVENT_THRESHOLD<=.38)
      return Array.from({length:count},(_,i)=>i);
    const found=new Set<number>();
    // Ordinary title-word overlap needs at least two distinct words; a named
    // hazard has a separate key, as do all source/subject/topic/object signals.
    const titleHits=new Map<number,number>();
    for(const key of this.features(story))for(const index of this.postings.get(key)||[]){
      if(key.startsWith("word:"))titleHits.set(index,(titleHits.get(index)||0)+1);
      else if(!key.startsWith("alias:"))found.add(index);
    }
    for(const [index,hits] of titleHits)if(hits>=2)found.add(index);
    return [...found].sort((a,b)=>a-b);
  }
}

// A report can describe the response to an occurrence without repeating its
// action verb. Require a named subject actually printed in BOTH headlines and
// a shared, specific ongoing-incident reference, rather than a shared category.
// The existing publication window is a bounded proxy, never an occurrence date.
const canonical=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const genericSubjects=new Set(["supreme court","high court","government","police","ministry","central bank","united states","india","world","market","stock market"]);
const ongoingIncidentTerms=[/\b(?:outage|blackout|disruption)\b/i,/\b(?:escaped|escape|elusive|capture|search)\b/i,/\b(?:evacuation|evacuated|evacuate)\b/i,/\b(?:recall|recalled)\b/i];
function sharedOngoingReference(a:InsightStory,b:InsightStory,cfg:InsightConfig):boolean {
  if(!Number.isFinite(a.publishedAt)||!Number.isFinite(b.publishedAt)||Math.abs(a.publishedAt-b.publishedAt)>cfg.MAX_STORY_AGE_HOURS*3600000)return false;
  if(!ongoingIncidentTerms.some(pattern=>pattern.test(a.title)&&pattern.test(b.title)))return false;
  const x=" "+canonical(a.title)+" ",y=" "+canonical(b.title)+" ";
  const names=new Set(subject(a).map(canonical).filter(name=>name.includes(" ")&&!genericSubjects.has(name)));
  return subject(b).map(canonical).some(name=>names.has(name)&&x.includes(" "+name+" ")&&y.includes(" "+name+" "));
}

/** Subject similarity alone is a related topic, not occurrence identity. */
export function compareOccurrence(a:InsightStory,b:InsightStory,cfg:InsightConfig,context:ClusterComparisonContext):OccurrenceComparison {
  if(hasConflictingEventIdentity(a,b,context.occurrences))return {relation:"distinct",score:0,raw:0,reason:"explicit occurrence conflict"};
  const pair=compareTopicFeatures(a,b,context.topics);
  const raw=eventSimilarity(a,b,context,pair);
  const eventA=explicitEventId(a),eventB=explicitEventId(b);
  if(eventA&&eventA===eventB)return {relation:"same",score:1,raw,reason:"source occurrence identity"};
  if(Math.abs(a.publishedAt-b.publishedAt)<=cfg.MAX_STORY_AGE_HOURS*3600000&&hasSharedNamedEventSignature(a,b,context.topics))return {relation:"same",score:1,raw,reason:"named occurrence signature"};
  if(sharedOngoingReference(a,b,cfg))return {relation:"same",score:1,raw,reason:"explicit shared ongoing incident reference"};
  const legacy=applyClusterOverrides(a,b,raw,cfg,context,pair);
  // Different response/action verbs do not prove distinct underlying incidents.
  // Explicit occurrence conflicts were already checked before positive evidence.
  const sameSubject=overlaps(subject(a),subject(b));
  const sameAction=overlaps(a.eventVerbs,b.eventVerbs);
  const objectA=referencedObject(a),objectB=referencedObject(b);
  const sameObject=Boolean(objectA&&objectA===objectB);
  // Reuse shared breaking-news occurrence policy, not its ranking or urgency.
  // Require topic evidence before this more expensive lexical identity check.
  if(pair.overlap>0&&sameBreakingEvent(a,b))return {relation:"same",score:1,raw,reason:"shared news occurrence evidence"};
  if(sameObject&&sameAction&&pair.shared&&legacy==="SAME")
    return {relation:"same",score:1,raw,reason:"shared subject, action and topic"};
  if(raw>=cfg.SAME_EVENT_THRESHOLD&&pair.shared)return {relation:"same",score:raw,raw,reason:"strong multi-signal association"};
  if(raw>=cfg.POSSIBLE_EVENT_THRESHOLD&&pair.shared&&(sameSubject||sameObject||sameAction))
    return {relation:"possible",score:raw,raw,reason:"compatible evidence; member comparison needed"};
  if(pair.shared&&(sameSubject||sameObject||legacy==="SAME"))
    return {relation:"related",score:Math.max(raw,pair.overlap),raw,reason:"related topic without sufficient occurrence identity"};
  return {relation:"uncertain",score:raw,raw,reason:"insufficient occurrence evidence"};
}
