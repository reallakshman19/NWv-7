import {digest} from './incremental-cache.mjs';
// Exact Float64 scores keyed by actual vector bytes. One shared corpus-key
// table; only surviving vectors are reused. No approximate ranking.
export function semanticScoreCache(previous,version){
 const valid=previous?.version===version&&Array.isArray(previous.keys)&&Array.isArray(previous.rows)&&previous.digest===digest([previous.keys,previous.rows]);
 const oldKeys=valid?previous.keys:[],oldIndex=new Map(oldKeys.map((key,i)=>[key,i]));
 const oldRows=new Map(valid?previous.rows:[]),next=new Map(),metrics={reused:0,computed:0};
 let keys=null,idx=null,oldOffsets=null;
 return {
  metrics,
  forAnchor(anchor,corpusKeys){
   if(!keys){keys=corpusKeys;idx=new Map(keys.map((key,i)=>[key,i]));
    oldOffsets=Int32Array.from(keys,key=>oldIndex.has(key)?oldIndex.get(key)*8:-1);
   }
   const old=oldRows.get(anchor),raw=typeof old==='string'?Buffer.from(old,'base64'):null;
   const prior=raw?.length===oldKeys.length*8?raw:null;
   let row=next.get(anchor);
   if(!row){row=Buffer.alloc(keys.length*8);for(let i=0;i<keys.length;i++)row.writeDoubleLE(NaN,i*8);}
   return {
    get(key,compute){
     const at=idx.get(key),offset=at*8,oldOffset=oldOffsets[at];
     let value=row.readDoubleLE(offset);
     if(!Number.isFinite(value))value=prior&&oldOffset>=0?prior.readDoubleLE(oldOffset):NaN;
     if(Number.isFinite(value))metrics.reused++;else{value=compute();metrics.computed++;}
     row.writeDoubleLE(value,offset);return value;
    },
    finish(){next.set(anchor,row);}
   };
  },
  snapshot(){
   if(!keys&&valid)return previous;
   const current=keys||[],rows=[...next].map(([anchor,row])=>[anchor,row.toString('base64')]);
   return {version,keys:current,rows,digest:digest([current,rows])};
  }
 };
}
