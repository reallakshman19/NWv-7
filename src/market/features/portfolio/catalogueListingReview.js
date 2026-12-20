import {exactListingIdentity,listingFingerprint,listingFromCatalogue,normalizeListingIdentity} from './listingIdentity.js';

// A candidate found by code is not the recorded identity. Never infer a
// qualification, transfer a trade, or inherit a price from search results.
export function reviewCatalogueListing(records,conflicts,base,recorded){
  const rows=records.filter(r=>r.key===base),conflictIds=new Set(conflicts.map(r=>r.id));
  let identity=null;
  try{identity=normalizeListingIdentity(recorded,base);}catch{return {state:'MISMATCH',matches:rows.length};}
  if(!identity)return {state:rows.length===1&&!conflictIds.has(rows[0].id)?'CANDIDATE_ONLY':rows.length?'AMBIGUOUS':'NOT_FOUND',matches:rows.length};
  if(!exactListingIdentity(identity))return {state:'INCOMPLETE',matches:rows.length};
  const matched=rows.filter(r=>{
    try{return !conflictIds.has(r.id)&&listingFingerprint(listingFromCatalogue(r))===listingFingerprint(identity);}catch{return false;}
  });
  return {state:matched.length===1?'EXACT_RECORDED':rows.length?'MISMATCH':'NOT_FOUND',matches:rows.length};
}

export const listingReviewLabel={
  CANDIDATE_ONLY:'Catalogue candidate, not attached to this trade. Select the row to record its identity.',
  AMBIGUOUS:'Catalogue has ambiguous or conflicting candidates. No identity is inferred.',
  NOT_FOUND:'Recorded code not found in the local catalogue. A manually recorded trade can still be retained.',
  INCOMPLETE:'Attached metadata is incomplete; exact-source pricing is not qualified.',
  MISMATCH:'Recorded listing is not uniquely corroborated by the local catalogue. The recorded identity is retained; do not silently replace it.',
  EXACT_RECORDED:'Recorded exact listing matches local catalogue metadata (not price evidence).'
};
