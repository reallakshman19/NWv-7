import type { InsightStory } from "../types";
import { BREAKING_POLICY } from "../../../services/breakingNewsIntelligence.js";
import { explicitEventId, referencedObject, namedHazardIdentities } from "./eventOccurrenceIdentity";
import {readSourceAssertion,assertionKeys,createAssertionActorIndex,readEditorialEvidence,supportsEditorialClaim,cleanAssertionText} from "./sourceAssertion.js";
import {readScopedReferences,scopedReferenceKeys} from "./scopedReferences.js";

const stop=new Set<string>([...BREAKING_POLICY.stopwords,...BREAKING_POLICY.genericEventTokens,
  "this","that","these","those","their","there","have","had","been","being","about","from",
  "what","when","where","which","while","would","could","should","how","why","more","most",
  "india","indian","world","global","country","today","yesterday","tomorrow","said","people"]);
const aliases=BREAKING_POLICY.eventAliases as Record<string,string>;
const canonical=(v:string)=>v.normalize("NFKC").toLowerCase().replace(/[’']s\b/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const tokens=(v:string)=>canonical(v).split(/\s+/).filter(x=>x.length>2&&!stop.has(x)&&!/^\d+$/.test(x)).map(x=>aliases[x]||x);
const list=(v:unknown):string[]=>Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"&&!!x.trim()):[];
const genericSubjects=new Set<string>([...BREAKING_POLICY.anchorExclusions,"government","police","ministry","central bank","india","world","market","stock market"]);
const namedSubjects=(s:InsightStory)=>[...list(s.entities?.people),...list(s.entities?.orgs),...list(s.entities?.products)]
  .map(canonical).filter(x=>x.length>2&&!genericSubjects.has(x));
const intersection=(a:Set<string>,b:Set<string>)=>[...a].filter(x=>b.has(x));

export interface ReferenceFeatures {
  title:Set<string>; body:Set<string>; subjects:Set<string>; numbers:Set<string>;
  eventId:string; objectId:string; hazards:Set<string>; compound:boolean;
  keys:Set<string>; text:string; assertion:ReturnType<typeof readSourceAssertion>; scoped:ReturnType<typeof readScopedReferences>;
}
export interface ReferenceEvidence {
  shared:string[]; head:string[]; phrases:string[]; subject:boolean; number:boolean;
  containment:number; scope:"compatible"|"compound-versus-single"|"different-named-hazard";
}
/** Compound scope is evidence about the article, not a claim that all named
 * events occurred together. Learn possible names from the edition, rather than
 * treating capitalized words after a generic disaster noun as event IDs. */
export function readHazardScope(title:string,known:ReadonlySet<string>) {
  const text=String(title||"");
  const hazard=/\b(?:cyclones?|hurricanes?|typhoons?|storms?)\b/i.test(text);
  const names=new Set(hazard?namedHazardIdentities(text):[]);
  if(hazard){
    const words=new Set(canonical(text).split(/\s+/));
    for(const name of known)if(words.has(name))names.add(name);
    const lists=text.matchAll(/\b(?:Cyclones?|Hurricanes?|Typhoons?|Storms?)\s+[“”‘’"']*([A-Z][a-z-]{2,})[“”‘’"']*\s*(?:,|and|&)\s*[“”‘’"']*([A-Z][a-z-]{2,})/g);
    for(const match of lists)if(known.has(match[1].toLowerCase())||known.has(match[2].toLowerCase())){
      names.add(match[1].toLowerCase());names.add(match[2].toLowerCase());
    }
  }
  const compound=hazard&&(names.size>1||/\b(?:twin|two|multiple|pair of)\s+(?:(?:tropical|cyclonic|named|severe)\s+)*(?:cyclones|storms|hurricanes|typhoons)\b/i.test(text));
  return {names,compound};
}
const pairs=(words:string[])=>new Set(words.slice(0,-1).map((word,i)=>word+" "+words[i+1]));
type Prepared=ReferenceFeatures&{headPhrases:Set<string>;bodyPhrases:Set<string>};
export class EpisodeReferenceContext {
  private features=new WeakMap<InsightStory,Prepared>();
  private df=new Map<string,number>();
  private weights=new Map<string,number>();
  private titleWeights=new WeakMap<Prepared,number>();
  private headlineAssertions=new WeakMap<InsightStory,ReturnType<typeof readEditorialEvidence>["titleClaims"]>();
  private names=new Set<string>();
  private size:number;
  readonly assertionActors:ReturnType<typeof createAssertionActorIndex>;
  constructor(rows:InsightStory[]){
    this.size=rows.length;
    for(const row of rows)for(const name of namedHazardIdentities(row.title))this.names.add(name);
    for(const row of rows)for(const word of this.get(row).body)this.df.set(word,(this.df.get(word)||0)+1);
    for(const [word,count] of this.df)this.weights.set(word,Math.log((1+this.size)/(1+count))+1);
    this.assertionActors=createAssertionActorIndex(rows.map(row=>this.get(row).assertion));
  }
  get(row:InsightStory):Prepared {
    const cached=this.features.get(row);if(cached)return cached;
    const titleWords=tokens(row.title||"");
    const summaryWords=tokens(row.summary||"");
    const title=new Set(titleWords),body=new Set([...titleWords,...summaryWords]);
    const text=canonical((row.title||"")+" "+(row.summary||""));
    const subjects=new Set(namedSubjects(row).filter(x=>(" "+text+" ").includes(" "+x+" ")));
    const {names:hazards,compound}=readHazardScope(row.title,this.names);
    const eventId=explicitEventId(row),objectId=referencedObject(row),assertion=readSourceAssertion(row),scoped=readScopedReferences(row);
    const keys=new Set([
      ...body,...assertionKeys(assertion),...scopedReferenceKeys(scoped),...Array.from(subjects,x=>"subject:"+x),...Array.from(hazards,x=>"hazard:"+x),
      ...(eventId?["event:"+eventId]:[]),...(objectId?["object:"+objectId]:[]),
    ]);
    const value={title,body,subjects,numbers:new Set(list(row.numbers).map(canonical)),eventId,objectId,
      hazards,compound,keys,text,assertion,scoped,headPhrases:pairs(titleWords),bodyPhrases:new Set([...pairs(titleWords),...pairs(summaryWords)])};
    this.features.set(row,value);return value;
  }
  // A complete strict headline proposition may resolve partial source scope.
  // An embedded or contextual claim is insufficient.
  completeHeadlineAgreement(a:InsightStory,b:InsightStory):boolean {
    const read=(row:InsightStory)=>{
      let claims=this.headlineAssertions.get(row);
      if(!claims){
        const title=cleanAssertionText(row.title);
        claims=readEditorialEvidence({title}).titleClaims.filter(claim=>claim.basis!=="role-action"&&cleanAssertionText(claim.scope)===title);
        this.headlineAssertions.set(row,claims);
      }
      return claims;
    };
    return read(a).some(left=>read(b).some(right=>supportsEditorialClaim(left,right)));
  }
  scope(a:ReferenceFeatures,b:ReferenceFeatures):ReferenceEvidence["scope"] {
    if(a.compound!==b.compound&&(a.compound||b.compound)&&(a.hazards.size||b.hazards.size))
      return "compound-versus-single";
    if(a.hazards.size&&b.hazards.size&&!intersection(a.hazards,b.hazards).length)
      return "different-named-hazard";
    return "compatible";
  }
  compare(a:InsightStory,b:InsightStory):ReferenceEvidence {
    const x=this.get(a),y=this.get(b);
    const head=intersection(x.title,y.title);
    const ab=intersection(x.title,y.body),ba=intersection(y.title,x.body);
    const shared=[...new Set([...ab,...ba])];
    const phrases=[...new Set([...intersection(x.headPhrases,y.bodyPhrases),...intersection(y.headPhrases,x.bodyPhrases)])];
    const weight=(word:string)=>this.weights.get(word)??(Math.log(1+this.size)+1);
    const cover=(all:Prepared,common:string[])=>{
      let d=this.titleWeights.get(all);
      if(d===undefined){d=0;for(const word of all.title)d+=weight(word);this.titleWeights.set(all,d);}
      let n=0;for(const word of common)n+=weight(word);
      return d?Math.min(1,n/d):0;
    };
    return {shared,head,phrases,subject:intersection(x.subjects,y.subjects).length>0,
      number:intersection(x.numbers,y.numbers).length>0,containment:Math.max(cover(x,ab),cover(y,ba)),scope:this.scope(x,y)};
  }
}
/** Inverted index over actual source-text references. Candidate retrieval and
 * the pair predicate share the same necessary condition: two text references
 * or a typed identity key. No arbitrary top-K cutoff. */
export class EpisodeReferenceIndex {
  private postings=new Map<string,number[]>();
  private rows:Array<{story:InsightStory;cluster:number}>=[];
  constructor(private references:EpisodeReferenceContext){}
  add(cluster:number,story:InsightStory){
    const row=this.rows.length;this.rows.push({story,cluster});
    for(const key of this.references.get(story).keys){
      let posting=this.postings.get(key);if(!posting){posting=[];this.postings.set(key,posting);}posting.push(row);
    }
  }
  candidates(story:InsightStory,exhaustive=false){
    if(exhaustive)return this.rows;
    const counts=new Map<number,number>(),direct=new Set<number>();
    for(const key of this.references.get(story).keys)for(const row of this.postings.get(key)||[]){
      if(key.includes(":"))direct.add(row);
      else counts.set(row,(counts.get(row)||0)+1);
    }
    for(const [row,count] of counts)if(count>=2)direct.add(row);
    return [...direct].sort((a,b)=>a-b).map(row=>this.rows[row]);
  }
}
