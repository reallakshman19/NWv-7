// Retain exact pairwise identity decisions across article updates, not greedy
// cluster memberships: re-evaluate ordering and complete-link membership to
// preserve deterministic cold-run parity after inserts, removals and splits.
export function createComparisonCache(maxPairs=20000,maxRows=6000){
  const versions=new Map(),pairs=new Map();let serial=0,hits=0,misses=0,policy=null,checkpoint=null;
  function version(row){
    const key=row.key;
    const signature=JSON.stringify([row.title,row.headline,row.description,row.summary,row.text,row.publishedAt,row.pubDate,row.date,row.extractedDate,row.planDate,row.releaseDate,row.eventId,row.event_id,row.eventDate,row.eventStartAt,row.eventStartDate,row.city,row.location?.city,row.geo?.city,row.canonicalUrl,row.canonical_url,row.url,row.link,row.canonicalId,row.canonical_id,row.id,row.hiddenKey,row.content,row.snippet,row.keywords,row.tags,row.source,row.sourceGroup]);
    let entry=versions.get(key);
    if(!entry||entry.signature!==signature){
      entry={signature,version:++serial};versions.set(key,entry);
      if(versions.size>maxRows)versions.delete(versions.keys().next().value);
    }
    return entry.version;
  }
  return {
    prepare(rows,policyKey,compare){
      if(policy!==policyKey){policy=policyKey;pairs.clear();}
      const ids=new Map(rows.map(row=>[row,version(row)]));
      return (a,b)=>{
        const x=ids.get(a),y=ids.get(b);
        const key=x<y?x+':'+y:y+':'+x;
        if(pairs.has(key)){hits++;return pairs.get(key);}
        misses++;
        const result=compare(a,b);pairs.set(key,result);
        if(pairs.size>maxPairs)pairs.delete(pairs.keys().next().value);
        return result;
      };
    },
    membership(rows,key){
      const ids=rows.map(version);
      let prefix=0;
      if(checkpoint?.key===key)while(prefix<ids.length&&prefix<checkpoint.ids.length&&ids[prefix]===checkpoint.ids[prefix])prefix++;
      const assignments=checkpoint?.key===key?checkpoint.assignments.slice(0,prefix):[];
      return {prefix,assignments,commit(next){checkpoint={key,ids,assignments:[...next]};}};
    },
    stats(){return {hits,misses,pairs:pairs.size};}
  };
}
