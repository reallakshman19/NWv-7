import type { InsightStory, InsightConfig } from "../types";
import { eventSimilarity, applyClusterOverrides, type ClusterComparisonContext } from "../dedup/dedup";
import { compareTopicFeatures, hasSharedNamedEventSignature, getStoryTopicTokens } from "./topicCohesion";
import { hasConflictingEventIdentity, explicitEventId, referencedObject } from "./eventOccurrenceIdentity";
import { sameBreakingEvent, BREAKING_POLICY } from "../../../services/breakingNewsIntelligence.js";

export type OccurrenceRelation = "same" | "possible" | "related" | "distinct" | "uncertain";
export interface OccurrenceComparison { relation: OccurrenceRelation; score: number; reason: string; raw: number }
const lower = (values: string[]) => new Set(values.map(value => value.toLowerCase()));
const overlaps = (a: string[], b: string[]) => { const keys = lower(a); return b.some(value => keys.has(value.toLowerCase())); };
const subject = (story: InsightStory) => [...story.entities.people, ...story.entities.orgs, ...story.entities.products];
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
    ...Object.entries(story.entities).flatMap(([kind,values])=>values.map(value=>kind+":"+value.toLowerCase())),
    ...subject(story).map(value=>"subject:"+value.toLowerCase()),
    ...story.eventVerbs.map(value=>"verb:"+value.toLowerCase()),
    ...story.numbers.map(value=>"number:"+value.toLowerCase()),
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
    for(const key of this.features(story))for(const index of this.postings.get(key)||[])found.add(index);
    return [...found].sort((a,b)=>a-b);
  }
}

/** Subject similarity alone is a related topic, not occurrence identity. */
export function compareOccurrence(a:InsightStory,b:InsightStory,cfg:InsightConfig,context:ClusterComparisonContext):OccurrenceComparison {
  if(hasConflictingEventIdentity(a,b,context.occurrences))return {relation:"distinct",score:0,raw:0,reason:"explicit occurrence conflict"};
  const pair=compareTopicFeatures(a,b,context.topics);
  const raw=eventSimilarity(a,b,context,pair);
  const eventA=explicitEventId(a),eventB=explicitEventId(b);
  if(eventA&&eventA===eventB)return {relation:"same",score:1,raw,reason:"source occurrence identity"};
  if(hasSharedNamedEventSignature(a,b,context.topics))return {relation:"same",score:1,raw,reason:"named occurrence signature"};
  const legacy=applyClusterOverrides(a,b,raw,cfg,context,pair);
  if(legacy==="DIFFERENT")return {relation:"distinct",score:0,raw,reason:"existing identity conflict"};
  const sameSubject=overlaps(subject(a),subject(b));
  const sameAction=overlaps(a.eventVerbs,b.eventVerbs);
  const objectA=referencedObject(a),objectB=referencedObject(b);
  const sameObject=Boolean(objectA&&objectA===objectB);
  // Reuse shared breaking-news occurrence policy, not its ranking or urgency.
  // Require topic evidence before this more expensive lexical identity check.
  if(pair.overlap>0&&sameBreakingEvent(a,b))return {relation:"same",score:1,raw,reason:"shared news occurrence evidence"};
  if((sameSubject||sameObject)&&sameAction&&pair.shared&&legacy==="SAME")
    return {relation:"same",score:1,raw,reason:"shared subject, action and topic"};
  if(raw>=cfg.SAME_EVENT_THRESHOLD&&pair.shared)return {relation:"same",score:raw,raw,reason:"strong multi-signal association"};
  if(raw>=cfg.POSSIBLE_EVENT_THRESHOLD&&pair.shared&&(sameSubject||sameObject||sameAction))
    return {relation:"possible",score:raw,raw,reason:"compatible evidence; member comparison needed"};
  if(pair.shared&&(sameSubject||sameObject||legacy==="SAME"))
    return {relation:"related",score:Math.max(raw,pair.overlap),raw,reason:"related topic without sufficient occurrence identity"};
  return {relation:"uncertain",score:raw,raw,reason:"insufficient occurrence evidence"};
}
