import { InsightStory } from "../types";
import { namedHazardIdentities } from "./eventOccurrenceIdentity";
import { hasSharedMeetingIdentity } from "./meetingIdentity";

const TOPIC_STOP_WORDS = new Set([
  "about", "after", "again", "against", "ahead", "among", "around", "before",
  "being", "between", "could", "during", "every", "first", "from", "have",
  "into", "latest", "more", "news", "over", "said", "says", "their", "there",
  "these", "this", "those", "through", "under", "update", "when", "where",
  "which", "while", "with", "would", "will", "your"
]);

const TOPIC_BOOST_PATTERNS = [
  /\b[A-Z][a-z]+\s+(Bank|Group|Corp|Ltd|Limited|Ministry|Court|Agency|Airlines|Motors|Energy|Power|Police|University)\b/g,
  /\b[A-Z]{2,}\b/g,
  /\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g,
];

// Content-derived memo only: include every mutable input and bound memory.
// A centroid comparison copies the story object, so object-identity caching
// alone would still repeat this tokenization for every pair in the corpus.
const topicTokenMemo = new Map<string, readonly string[]>();
const MAX_TOPIC_MEMO_ENTRIES = 1024;

function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

function tokenize(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map(normalizeToken)
    .filter(token => token.length >= 4)
    .filter(token => !TOPIC_STOP_WORDS.has(token));
}

function boostedTopicPhrases(text: string): string[] {
  const phrases: string[] = [];

  for (const pattern of TOPIC_BOOST_PATTERNS) {
    for (const match of String(text || "").matchAll(pattern)) {
      const phrase = normalizeToken(match[0]);
      if (phrase.length >= 4) phrases.push(phrase);
    }
  }

  return phrases;
}

export function getStoryTopicTokens(story: InsightStory): string[] {
  const memoKey = JSON.stringify([
    story.title, story.summary, story.category, story.region,
    story.entities?.orgs, story.entities?.places, story.entities?.people,
    story.entities?.products, story.keywords,
  ]);
  const cached = topicTokenMemo.get(memoKey);
  if (cached) return [...cached];
  const text = [
    story.title,
    story.summary,
    story.category,
    story.region,
    ...(story.entities?.orgs || []),
    ...(story.entities?.places || []),
    ...(story.entities?.people || []),
    ...(story.entities?.products || []),
    ...(story.keywords || []),
  ].filter(Boolean).join(" ");

  const tokens = [
    ...tokenize(text),
    ...boostedTopicPhrases(`${story.title || ""} ${story.summary || ""}`),
    ...(story.entities?.orgs || []).map(normalizeToken),
    ...(story.entities?.places || []).map(normalizeToken),
  ].filter(Boolean);

  const counts = new Map<string, number>();

  for (const token of tokens) {
    counts.set(token, (counts.get(token) || 0) + 1);
  }

  const result = [...counts.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })
    .map(([token]) => token)
    .slice(0, 16);
  if (memoKey.length <= 8192) {
    if (topicTokenMemo.size >= MAX_TOPIC_MEMO_ENTRIES) {
      topicTokenMemo.delete(topicTokenMemo.keys().next().value!);
    }
    topicTokenMemo.set(memoKey, [...result]);
  }
  return result;
}

// Generic geographic / filler tokens that appear across unrelated stories and must
// NOT drive topic cohesion (kept in sync with hasSharedTopicSignature's exclusion).
const GENERIC_TOPIC_TOKENS = /^(india|indian|world|global|country|countries|record|report|reports|people|year|years|national|international|news|update|updates|live|latest|today|breaking)$/;

// Sparse browser embeddings can omit short names (for example a named cyclone
// or a person's surname). Do not lower the general similarity threshold: use
// names actually printed in BOTH headlines, backed by event-specific wording.
const GENERIC_NAME_WORDS = new Set([
  ...TOPIC_STOP_WORDS, "india", "indian", "world", "national", "international",
  "minister", "ministry", "government", "court", "supreme", "high", "police",
  "bank", "business", "market", "markets", "news", "day", "year", "state",
  "city", "new", "live", "updates", "report", "reports", "today",
  "cyclone", "hurricane", "typhoon", "storm", "warning", "alert", "threat",
  "united", "states", "kingdom", "saudi", "arabia", "middle", "east",
  "tamil", "nadu", "university", "college", "school", "hospital",
]);

function headlineNames(title: string): string[][] {
  return [...String(title || "").matchAll(/\b(?:[A-Z][a-z]+\s+){1,3}[A-Z][a-z]+\b/g)]
    .map(match => match[0].toLowerCase().split(/\s+/))
    .filter(words => words.filter(word => !GENERIC_NAME_WORDS.has(word)).length >= 2);
}

const NAMED_INCIDENT_SIGNALS = [
  /\b(?:kill(?:ed|ing)?|dead|death|terrorist|encounter)\b/i,
  /\b(?:arrest(?:ed)?|detain(?:ed)?|custody)\b/i,
  /\b(?:outage|blackout|disruption)\b/i,
  /\b(?:demerg(?:e|es|ed|er)|merg(?:e|es|ed|er))\b/i,
  /\b(?:fire|blaze|arson)\b/i,
  /\b(?:crash|collision|derailment)\b/i,
  /\b(?:protest|rally|march|sloganeering|adjourned)\b/i,
];

// The caller owns this context for a synchronous clustering pass. Story
// text and entity arrays are stable throughout that pass; centroid wrappers
// are replaced when membership changes. No pair results survive a refresh.
type NamedTitleFeatures={mask:number;names?:string[][];nameKeys?:Set<string>;tokens?:Set<string>;hazardWords?:Set<string>;hazardMention:boolean};
function prepareNamedTitle(title:string):NamedTitleFeatures{
 let mask=0;
 for(let i=0;i<NAMED_INCIDENT_SIGNALS.length;i++)if(NAMED_INCIDENT_SIGNALS[i].test(title))mask|=1<<i;
 return {mask,hazardMention:/\b(?:cyclone|hurricane|typhoon|storm)\b/i.test(title)};
}
export function createTopicFeatureContext(){
 const sets=new WeakMap<InsightStory,Set<string>>();
 const hazards=new Map<string,string[]>();
 const named=new Map<string,NamedTitleFeatures>();
 function namedFeatures(title:string){
  let value=named.get(title);
  if(!value){value=prepareNamedTitle(title);named.set(title,value);}
  return value;
 }
 return {
  namedFeatures,
  tokens(story:InsightStory){let set=sets.get(story);if(!set){set=new Set(getStoryTopicTokens(story));sets.set(story,set);}return set;},
  hazards(title:string){let value=hazards.get(title);if(!value){value=namedHazardIdentities(title);hazards.set(title,value);}return value;},
 };
}
export type TopicFeatureContext=ReturnType<typeof createTopicFeatureContext>;
export function hasSharedNamedEventSignature(a: InsightStory, b: InsightStory, context?:TopicFeatureContext): boolean {
  if (hasSharedMeetingIdentity(a, b)) return true;
  const aHazards = context?context.hazards(a.title):namedHazardIdentities(a.title);
  const bHazards = context?context.hazards(b.title):namedHazardIdentities(b.title);
  // A multi-event roundup must not bridge two separately named hazards.
  if (aHazards.length || bHazards.length) {
    if (aHazards.length > 1 || bHazards.length > 1) return false;
    if (aHazards.length === 1 && bHazards.length === 1) return aHazards[0] === bHazards[0];
    const name = aHazards[0] || bHazards[0];
    const otherTitle = aHazards.length ? b.title : a.title;
    const feature=context?.namedFeatures(otherTitle);
    const words=feature?(feature.hazardWords??=new Set(String(otherTitle||"").toLowerCase().match(/[a-z-]+/g)||[])):new Set(String(otherTitle||"").toLowerCase().match(/[a-z-]+/g)||[]);
    return (feature?feature.hazardMention:/\b(?:cyclone|hurricane|typhoon|storm)\b/i.test(otherTitle))&&words.has(name);
  }

  // A brand, institution or venue is not an event. Shared names opt in only
  // with the same explicit incident type, plus the separate wording test below.
  // Product launches and loosely related controversies stay on the normal path.
  const x=context?.namedFeatures(a.title),y=context?.namedFeatures(b.title);
  if(x&&y?!(x.mask&y.mask):!NAMED_INCIDENT_SIGNALS.some(pattern=>pattern.test(a.title)&&pattern.test(b.title)))return false;
  const aNames=x?(x.names??=headlineNames(a.title)):headlineNames(a.title);
  const bNameKeys=y?(y.nameKeys??=new Set((y.names??=headlineNames(b.title)).map(words=>words.join(" ")))):new Set(headlineNames(b.title).map(words=>words.join(" ")));
  const aTokens=x?(x.tokens??=new Set(tokenize(a.title).filter(word=>!GENERIC_NAME_WORDS.has(word)))):new Set(tokenize(a.title).filter(word=>!GENERIC_NAME_WORDS.has(word)));
  const bTokens=y?(y.tokens??=new Set(tokenize(b.title).filter(word=>!GENERIC_NAME_WORDS.has(word)))):new Set(tokenize(b.title).filter(word=>!GENERIC_NAME_WORDS.has(word)));
  return aNames.some(words => bNameKeys.has(words.join(" ")) &&
    [...aTokens].filter(word => !words.includes(word) && bTokens.has(word)).length >= 2);
}

// Evaluate overlap and strong signature in one traversal. The generic-token
// exclusions for containment and strong signatures intentionally differ.
export function compareTopicFeatures(a:InsightStory,b:InsightStory,context?:TopicFeatureContext){
 const aTokens=context?context.tokens(a):new Set(getStoryTopicTokens(a));
 const bTokens=context?context.tokens(b):new Set(getStoryTopicTokens(b));
 let intersection=0,nonGenericShared=0,strong=0;
 for(const token of aTokens){
  if(!bTokens.has(token))continue;
  intersection++;
  if(!GENERIC_TOPIC_TOKENS.test(token))nonGenericShared++;
  if(!/^(india|indian|world|global|country|countries|record|report|people|year|years|national|international)$/.test(token)&&
    (token.length>=7||/bank|ministry|court|market|shares|outage|policy|election|storm|crash|launch|strike|attack|regulator/.test(token)))strong++;
 }
 const union=aTokens.size+bTokens.size-intersection;
 const jaccard=union===0?0:intersection/union;
 const containment=nonGenericShared>=1?intersection/Math.max(1,Math.min(aTokens.size,bTokens.size)):0;
 const overlap=Math.max(jaccard,containment*0.72);
 return {overlap,shared:overlap>=0.42||strong>=3};
}
export function topicTokenOverlap(a:InsightStory,b:InsightStory):number{return compareTopicFeatures(a,b).overlap;}
export function hasSharedTopicSignature(a:InsightStory,b:InsightStory):boolean{return compareTopicFeatures(a,b).shared;}
export function getTopicCohesionDiagnostics(a: InsightStory, b: InsightStory) {
  const aTokens = getStoryTopicTokens(a);
  const bTokens = getStoryTopicTokens(b);
  const bSet = new Set(bTokens);
  const shared = aTokens.filter(token => bSet.has(token));

  return {
    topicOverlap: topicTokenOverlap(a, b),
    sharedTopicSignature: hasSharedTopicSignature(a, b),
    aTokens,
    bTokens,
    sharedTokens: shared,
  };
}
