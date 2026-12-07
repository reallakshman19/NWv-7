// A pending urgent publication cannot be replaced by a later routine timer.
// A later urgent event can share the already scheduled publication.
export function selectProjectionWork(current,next){
 if(!current)return next;
 if(current.fast&&!next.fast)return current;
 if(next.fast&&!current.fast)return next;
 if(current.force&&!next.force)return current;
 if(next.force&&!current.force)return next;
 return current.due<=next.due?current:next;
}
export function needsFastProjection(before,after,event){
 if(!after)return false;
 if(event.healthPriority===true)return true;
 const active=after.incident?.state==='active',priorActive=before?.incident?.state==='active';
 if(!before)return active||after.usable===false;
 if(active!==priorActive||before.incident?.id!==after.incident?.id)return true;
 if(active||priorActive)return before.phase!==after.phase||before.usable!==after.usable||before.reasonCodes?.[0]!==after.reasonCodes?.[0]||before.delivery!==after.delivery||before.coverage!==after.coverage;
 return before.usable!==after.usable&&(before.usable===false||after.usable===false);
}
