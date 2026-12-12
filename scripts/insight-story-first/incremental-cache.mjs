import {createHash} from 'node:crypto';
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// Retain only entries used by the current publication, with dependency keys.
export function incrementalCache(previous,version){
 const entries=previous?.entries;
 const valid=previous?.version===version&&Array.isArray(entries)&&entries.every(e=>Array.isArray(e)&&e.length===2&&typeof e[0]==='string')&&previous.digest===digest(entries);
 const prior=valid?new Map(entries):new Map(),next=new Map();
 const metrics={reused:0,computed:0};
 return {
  get(key,compute){
   if(next.has(key)){metrics.reused++;return next.get(key);}
   if(prior.has(key)){const value=prior.get(key);next.set(key,value);metrics.reused++;return value;}
   const value=compute();next.set(key,value);metrics.computed++;return value;
  },
  snapshot(){const current=[...next];if(valid&&entries.length===current.length&&current.every(([k,v],i)=>entries[i][0]===k&&entries[i][1]===v))return previous;return {version,digest:digest(current),entries:current};},
  metrics
 };
}
// Exact top K: the heap root is the worst retained row.
export function bestRanked(rows,limit,compare){
 if(limit===null||limit>=rows.length)return rows.sort(compare);
 if(!Number.isInteger(limit)||limit<0)throw Error('Invalid configured candidate count');
 if(!limit)return [];
 const heap=[];
 function swap(a,b){[heap[a],heap[b]]=[heap[b],heap[a]];}
 for(const row of rows){
  if(heap.length<limit){
   let at=heap.push(row)-1;
   while(at>0){const parent=(at-1)>>1;if(compare(heap[at],heap[parent])<=0)break;swap(at,parent);at=parent;}
  }else if(compare(row,heap[0])<0){
   heap[0]=row;let at=0;
   while(true){let worst=at;const l=at*2+1,r=l+1;
    if(l<heap.length&&compare(heap[l],heap[worst])>0)worst=l;
    if(r<heap.length&&compare(heap[r],heap[worst])>0)worst=r;
    if(worst===at)break;swap(at,worst);at=worst;
   }
  }
 }
 return heap.sort(compare);
}
