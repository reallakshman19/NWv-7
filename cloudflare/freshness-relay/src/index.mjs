import {SHARED_PUBLICATION_PATHS} from '../../../src/utils/sharedPublication.js';
import {acquireSectionsPublication} from './liveSections.mjs';
import {supervise} from './recovery.mjs';
const allowed = new Set(SHARED_PUBLICATION_PATHS);
export function allowedPublication(path){
  return allowed.has(path)||/^newsdata\/insight_story_first\/(?:manifest(?:\.previous)?|(?:detail|candidates)-[a-f0-9]{64})\.json$/.test(path);
}
function reply(status,body,origin){
  return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});
}
export async function relay(request,env){
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  const origins=String(env.ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(origin&&!origins.includes(origin))return reply(403,{error:'origin_not_allowed'});
  if(request.method!=='GET')return reply(405,{error:'method_not_allowed'},origin);
  if(url.pathname==='/live/sections'){
    if(env.LIVE_ACQUISITION_ENABLED!=='true')return reply(503,{error:'live_acquisition_not_configured'},origin);
    try{return reply(200,await acquireSectionsPublication(env),origin);}
    catch{return reply(503,{error:'live_acquisition_unavailable'},origin);}
  }
  const path=url.pathname.replace(/^\//,'');
  if(!allowedPublication(path))return reply(404,{error:'unknown_publication'},origin);
  if(!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(env.GITHUB_REPOSITORY||'')||!(/^[a-zA-Z0-9._-]+$/).test(env.GITHUB_REF||''))return reply(503,{error:'publication_not_configured'},origin);
  try{
    const upstream=await fetch('https://raw.githubusercontent.com/'+env.GITHUB_REPOSITORY+'/'+env.GITHUB_REF+'/public/'+path,{redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
    if(!upstream.ok)return reply(upstream.status===404?404:502,{error:'publication_unavailable'},origin);
    return new Response(upstream.body,{headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});
  }catch{return reply(502,{error:'publication_unavailable'},origin);}
}
export default {
 fetch:relay,
 async scheduled(_event,env){console.log(JSON.stringify(await supervise(env)));}
};
