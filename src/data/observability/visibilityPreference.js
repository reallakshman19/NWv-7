// Presentation preference only; the canonical worker capture policy is separate.
export const HEALTH_VISIBILITY_KEY='newsapp.diagnostics.visible';
export function createHealthVisibility(storageFactory=()=>globalThis.localStorage){
 let visible=true;
 try{visible=storageFactory()?.getItem(HEALTH_VISIBILITY_KEY)!=='off';}catch{/* unavailable storage */}
 const listeners=new Set();
 return {get:()=>visible,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
  set(next){const value=Boolean(next);if(value===visible)return;visible=value;
   try{storageFactory()?.setItem(HEALTH_VISIBILITY_KEY,value?'on':'off');}catch{/* session preference still works */}
   for(const fn of listeners){try{fn();}catch{/* advisory */}}
  }};
}
export const healthVisibility=createHealthVisibility();
