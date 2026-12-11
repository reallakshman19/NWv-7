export function claimQualification(claim){
 if(!claim)return '';
 return [claim.modality!=='publisher assertion'?claim.modality:null,claim.polarity&&claim.polarity!=='affirmative'?claim.polarity:null,claim.basis==='role-action'?'Candidate contribution':null].filter(Boolean).join(' · ');
}
