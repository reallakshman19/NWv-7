import type { InsightStory, InsightConfig } from "../types";
import { eventSimilarity, applyClusterOverrides, type ClusterComparisonContext } from "../dedup/dedup";
import { compareTopicFeatures, hasSharedNamedEventSignature } from "./topicCohesion";
import { hasConflictingEventIdentity } from "./eventOccurrenceIdentity";
import { createBreakingEventComparator } from "../../../services/breakingNewsIntelligence.js";
import { EpisodeReferenceContext } from "./episodeReference";
import {compareAssertionEvidence} from "./sourceAssertion.js";
import {compareScopedReferences} from "./scopedReferences.js";

export type OccurrenceRelation="same"|"thread"|"related"|"distinct"|"uncertain";
export interface OccurrenceComparison {relation:OccurrenceRelation;score:number;reason:string;raw:number;evidence:string[];scopedThread?:boolean}
export interface AssociationProfile {
  articles:number;candidatePairs:number;referencePairs:number;scoredPairs:number;
  breakingPairs:number;conflictChecks:number;preparationMs:number;associationMs:number;
  // Advisory replay only; no pair traces allocated for ordinary readers.
  traceTargets?:Map<string,Set<string>>;
  pairTrace?:Array<{leftId:string;rightId:string;retrieved:boolean;comparison:OccurrenceComparison|null;chosenId:string|null;chosenSame:boolean;leftAnchor:string|null;rightAnchor:string|null;leftSource:{title:string;summary:string;scoped:unknown};rightSource:{title:string;summary:string;scoped:unknown}}>;
}
export function createAssociationProfile(articles=0):AssociationProfile {
  return {articles,candidatePairs:0,referencePairs:0,scoredPairs:0,breakingPairs:0,conflictChecks:0,preparationMs:0,associationMs:0};
}
/** One edition owns immutable article features and pair decisions. No global
 * pair cache, no duplicate worker, no centroid-as-article identity. */
export class OccurrenceAssociator {
  private breaking=createBreakingEventComparator();
  constructor(readonly references:EpisodeReferenceContext,readonly profile=createAssociationProfile()){}
  compare(a:InsightStory,b:InsightStory,cfg:InsightConfig,context:ClusterComparisonContext):OccurrenceComparison {
    const x=this.references.get(a),y=this.references.get(b);
    const done=(relation:OccurrenceRelation,score:number,reason:string,raw=0,evidence:string[]=[]):OccurrenceComparison=>({relation,score,reason,raw,evidence});
    const directId=!!x.eventId&&x.eventId===y.eventId;
    const directObject=!!x.objectId&&x.objectId===y.objectId;
    const commonHazard=[...x.hazards].some(name=>y.hazards.has(name));
    const assertion=compareAssertionEvidence(x.assertion,y.assertion,this.references.assertionActors);
    const scoped=compareScopedReferences(x.scoped,y.scoped);
    // Cheap source-text necessary condition, before vector/topic/URL scoring.
    let common=0;for(const key of x.keys)if(y.keys.has(key)&&!key.includes(":")){common++;if(common>=2)break;}
    const commonSubject=[...x.subjects].some(name=>y.subjects.has(name));
    if(common<2&&!directId&&!directObject&&!commonHazard&&!commonSubject&&assertion.relation==="unknown"&&!scoped.direct.length&&!scoped.thread.length)return done("uncertain",0,"no specific shared source reference");
    this.profile.referencePairs++;
    const scope=this.references.scope(x,y);
    let prepared:ReturnType<EpisodeReferenceContext["compare"]>|undefined;
    const reference=()=>prepared??=this.references.compare(a,b);
    if(scope==="compound-versus-single")return done("related",reference().containment,"compound report and individual occurrence remain separate",0,[...x.hazards,...y.hazards]);
    if(scope==="different-named-hazard")return done("distinct",0,"different named hazards");
    this.profile.conflictChecks++;
    if(hasConflictingEventIdentity(a,b,context.occurrences))return done("distinct",0,"explicit occurrence conflict");
    if(directId)return done("same",1,"source occurrence identity",1,[x.eventId]);
    if(!Number.isFinite(a.publishedAt)||!Number.isFinite(b.publishedAt)||Math.abs(a.publishedAt-b.publishedAt)>cfg.MAX_STORY_AGE_HOURS*3600000)
      return done("related",reference().containment,"shared reference outside current edition window",0,reference().shared);
    // A shared reference must not erase an explicitly different reported state.
    if(assertion.relation==="thread")return {...done("related",reference().containment,"Different reported states within a shared assertion scope",0,assertion.evidence),scopedThread:true};
    if(scoped.direct.length)return done("same",1,"same specific source reference and action",1,scoped.direct);
    if(assertion.relation==="same")return done("same",1,"compatible source-attributed action and object",1,assertion.evidence);
    // The expensive lexical comparison is unnecessary for authoritative
    // direct matches and explicit conflicts; remaining decisions reuse it.
    const ref=reference();
    if(scoped.thread.length)return {...done("related",ref.containment,"Shared named developing-story reference; occurrence identity remains separate",0,scoped.thread),scopedThread:true};
    // A partial typed assertion is a related reference, not occurrence proof.
    // Apply this before lexical shortcuts, but retain authoritative direct keys.
    if(assertion.relation==="related")return done("related",ref.containment,"Partial source assertion scope; occurrence identity unresolved",0,assertion.evidence);
    if(commonHazard&&!x.compound&&!y.compound)return done("same",1,"same named hazard reference",1,[...x.hazards].filter(name=>y.hazards.has(name)));
    if(ref.shared.length<2&&!directObject)return assertion.relation==="related"?done("related",ref.containment,"Partial source assertion scope; occurrence identity unresolved",0,assertion.evidence):done("uncertain",0,"insufficient headline-to-report reference");
    // Only reference-bearing pairs reach the existing engine. Its overrides
    // propose a thread; they are not proof that two reported actions coincide.
    const pair=compareTopicFeatures(a,b,context.topics);
    this.profile.scoredPairs++;
    const raw=eventSimilarity(a,b,context,pair);
    if(hasSharedNamedEventSignature(a,b,context.topics))return done("same",1,"named occurrence evidence",raw,ref.shared);
    if(ref.head.length>=2){
      this.profile.breakingPairs++;
      if(this.breaking(a,b))return done("same",1,"shared direct news occurrence evidence",raw,ref.shared);
    }
    // Partial typed scope has already been handled before heuristic scoring.
    if(raw>=cfg.SAME_EVENT_THRESHOLD&&ref.phrases.length>0)return done("same",raw,"strong direct article reference",raw,ref.phrases);
    const legacy=applyClusterOverrides(a,b,raw,cfg,context,pair);
    const explicitReference=directObject||ref.phrases.length>0||ref.subject||
      ref.containment>=cfg.POSSIBLE_EVENT_THRESHOLD;
    if(explicitReference&&(legacy==="SAME"||raw>=cfg.POSSIBLE_EVENT_THRESHOLD||
        ref.containment>=cfg.POSSIBLE_EVENT_THRESHOLD))
      return done("thread",Math.max(raw,ref.containment),"shared developing-story reference; occurrence not established",raw,ref.phrases.length?ref.phrases:ref.shared);
    if(ref.subject||directObject||pair.shared||ref.phrases.length)
      return done("related",Math.max(raw,ref.containment),"related report; insufficient thread identity",raw,ref.shared);
    return done("uncertain",raw,"insufficient occurrence evidence",raw);
  }
}
export function compareOccurrence(a:InsightStory,b:InsightStory,cfg:InsightConfig,context:ClusterComparisonContext):OccurrenceComparison {
  return new OccurrenceAssociator(new EpisodeReferenceContext([a,b])).compare(a,b,cfg,context);
}
