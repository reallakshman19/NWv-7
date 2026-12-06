import {WEATHER_LOCATION_REGISTRY,resolveRegistryKey} from '../../services/weatherLocations.js';
// Independent of the transport service. No raw custom locations leave this
// module. Unknown or overflowing identities are unobserved, not conflated.
export function createWeatherScopeResolver(){
 const custom=new Map();
 return location=>{
  try{
   if(typeof location!=='string'||!location.trim())return null;
   const key=location.trim().toLowerCase();
   const canonical=resolveRegistryKey(key);
   if(canonical&&Object.hasOwn(WEATHER_LOCATION_REGISTRY,canonical)&&/^[a-z0-9_-]{1,64}$/.test(canonical))return canonical;
   if(!custom.has(key)&&custom.size<32)custom.set(key,'custom-'+(custom.size+1));
   return custom.get(key)||null;
  }catch{return null;}
 };
}
export const weatherDiagnosticScope=createWeatherScopeResolver();
