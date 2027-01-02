// Whether the maintenance controls show: Hybrid/Live, letter grades, the health icon, refresh and data
// status, ranking settings, Sandbox and Debug. Presentation only; the worker capture policy is separate.
export const HEALTH_VISIBILITY_KEY='newsapp.diagnostics.visible';
/** A server on this computer or its home network: the preview, not the app that readers open. */
export function isLocalPreview(host=globalThis.location?.hostname){
 return /^(localhost|.+\.localhost|\[::1\]|127(\.\d{1,3}){3}|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/.test(host||'');
}
export function createHealthVisibility(storageFactory=()=>globalThis.localStorage,local=isLocalPreview()){
 // The choice made in Settings wins. Without one they show in a local preview only.
 let visible=local;
 try{const saved=storageFactory()?.getItem(HEALTH_VISIBILITY_KEY);if(saved==='on'||saved==='off')visible=saved==='on';}catch{/* unavailable storage */}
 const listeners=new Set();
 return {get:()=>visible,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},
  set(next){const value=Boolean(next);if(value===visible)return;visible=value;
   try{storageFactory()?.setItem(HEALTH_VISIBILITY_KEY,value?'on':'off');}catch{/* session preference still works */}
   for(const fn of listeners){try{fn();}catch{/* advisory */}}
  }};
}
export const healthVisibility=createHealthVisibility();
