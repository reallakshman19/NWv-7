import policy from '../../config/insight_history.json';
// Lossless wire-only dictionary for repeated source strings and field names.
const encoding='registry-dictionary-v1';
const isRegistry=value=>value?.version===1&&Array.isArray(value.records)&&Array.isArray(value.active);
export function encodeInsightRegistry(registry){
 if(!isRegistry(registry))return registry;
 const keyIds=new Map(),valueCounts=new Map();
 const visit=value=>{
  if(typeof value==='string'){valueCounts.set(value,(valueCounts.get(value)||0)+1);return;}
  if(Array.isArray(value)){value.forEach(visit);return;}
  if(value&&typeof value==='object')for(const [key,item] of Object.entries(value)){if(item===undefined)continue;if(!keyIds.has(key))keyIds.set(key,keyIds.size);visit(item);}
 };
 visit(registry);
 const strings=[...valueCounts].filter(([value,n])=>n>1&&value.length>12).map(([value])=>value),ids=new Map(strings.map((v,i)=>[v,i]));
 const pack=value=>{
  if(typeof value==='string')return ids.has(value)?[-1,ids.get(value)]:value;
  if(Array.isArray(value))return [0,...value.map(pack)];
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>[String(keyIds.get(k)),pack(v)]));
  return value;
 };
 const packed={version:1,encoding,observedAt:registry.observedAt,historyHours:registry.historyHours,keys:[...keyIds.keys()],strings,data:pack(registry)};
 return JSON.stringify(packed).length<JSON.stringify(registry).length?packed:registry;
}
export function decodeInsightRegistry(value){
 if(isRegistry(value))return value;
 if(value?.version!==1||value.encoding!==encoding||!Array.isArray(value.keys)||!Array.isArray(value.strings))return null;
 const keys=value.keys,strings=value.strings;
 if(keys.some(k=>typeof k!=='string'||['__proto__','prototype','constructor'].includes(k))||new Set(keys).size!==keys.length||strings.some(s=>typeof s!=='string'))return null;
 let remaining=policy.maxRegistryDecodedBytes;
 const charge=n=>{remaining-=n;if(remaining<0)throw Error('registry expansion exceeds configured budget');};
 const unpack=(node,depth)=>{
  if(depth>policy.maxRegistryDepth)throw Error('registry nesting limit');
  if(Array.isArray(node)){
   if(node[0]===-1&&node.length===2&&Number.isInteger(node[1])&&node[1]>=0&&node[1]<strings.length){const s=strings[node[1]];charge(s.length*3+2);return s;}
   if(node[0]!==0)throw Error('invalid registry array tag');
   charge(node.length+2);return node.slice(1).map(v=>unpack(v,depth+1));
  }
  if(node&&typeof node==='object'){
   charge(2);return Object.fromEntries(Object.entries(node).map(([k,v])=>{const i=Number(k);if(!Number.isInteger(i)||String(i)!==k||i<0||i>=keys.length)throw Error('invalid registry key');charge(keys[i].length*3+4);return [keys[i],unpack(v,depth+1)];}));
  }
  if(typeof node==='string'){charge(node.length*3+2);return node;}
  if(node===null||typeof node==='boolean'||typeof node==='number'){charge(24);return node;}
  throw Error('invalid registry value');
 };
 try{const registry=unpack(value.data,0);return isRegistry(registry)&&registry.observedAt===value.observedAt&&registry.historyHours===value.historyHours?registry:null;}catch{return null;}
}
