/** Per-invocation exact pruning. Positions preserve original first-match order. */
export class RetainedCandidateIndex {
  private sizes=new Map<number,Set<number>>();
  private families=new Map<string,Set<number>>();
  private keys=new Map<number,{size:number;family:string}>();
  private change<K>(index:Map<K,Set<number>>,key:K,position:number,add:boolean){
    let bucket=index.get(key);
    if(add){if(!bucket){bucket=new Set();index.set(key,bucket);}bucket.add(position);}
    else if(bucket){bucket.delete(position);if(!bucket.size)index.delete(key);}
  }
  set(position:number,size:number,family:string){
    const old=this.keys.get(position);
    if(old){this.change(this.sizes,old.size,position,false);this.change(this.families,old.family,position,false);}
    this.keys.set(position,{size,family});this.change(this.sizes,size,position,true);this.change(this.families,family,position,true);
  }
  titlePositions(size:number,threshold:number){
    const positions:number[]=[];
    for(const [other,bucket] of this.sizes){
      const max=Math.max(size,other);
      if(max>0&&Math.min(size,other)/max<threshold)continue;
      for(const position of bucket)positions.push(position);
    }
    return positions.sort((a,b)=>a-b);
  }
  familyPositions(family:string){return [...(this.families.get(family)||[])].sort((a,b)=>a-b);}
}
