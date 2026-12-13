import {loadEdition} from './edition.mjs';
import {allowedPublication} from './publicationPaths.mjs';
import {streamFeed} from './streamFeed.mjs';
import {acquireSectionsPublication,publicLivePlan} from './liveSections.mjs';
import {supervise} from './recovery.mjs';
function reply(status,body,origin){
  return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});
}
export async function relay(request,env){
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  const origins=String(env.ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(origin&&!origins.includes(origin))return reply(403,{error:'origin_not_allowed'});
  if(request.method!=='GET')return reply(405,{error:'method_not_allowed'},origin);
  if(url.pathname==='/live/plan'||url.pathname.startsWith('/live/feed/')){
    if(env.LIVE_ACQUISITION_ENABLED!=='true')return reply(503,{error:'live_acquisition_not_configured'},origin);
    try{
      if(url.pathname==='/live/plan')return reply(200,publicLivePlan(env,url.searchParams.get('sections')),origin);
      return await streamFeed(env,decodeURIComponent(url.pathname.slice('/live/feed/'.length)),origin,url.searchParams.get('sections'));
    }catch{return reply(503,{error:'streaming_feed_unavailable'},origin);}
  }
  if(url.pathname==='/live/sections'){
    // Operator may enable streaming without exposing CPU-heavy aggregate acquisition.
    if(env.LIVE_AGGREGATE_ENABLED==='false')return reply(503,{error:'aggregate_acquisition_disabled',alternative:'/live/plan'},origin);
    if(env.LIVE_ACQUISITION_ENABLED!=='true')return reply(503,{error:'live_acquisition_not_configured'},origin);
    try{return reply(200,await acquireSectionsPublication(env,url.searchParams.get('sections')),origin);}
    catch{return reply(503,{error:'live_acquisition_unavailable'},origin);}
  }
  if(!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(env.GITHUB_REPOSITORY||'')||!(/^[a-zA-Z0-9._-]+$/).test(env.GITHUB_REF||''))return reply(503,{error:'publication_not_configured'},origin);
  if(url.pathname==='/publication-manifest.json'){
    try{return reply(200,await loadEdition(env),origin);}
    catch{return reply(503,{error:'manifest_unavailable'},origin);}
  }
  const pinned=url.pathname.match(/^\/edition\/([a-f0-9]{40})\/(.+)$/);
  const revision=pinned?.[1]||env.GITHUB_REF;
  const path=pinned?.[2]||url.pathname.replace(/^\//,'');
  if(!allowedPublication(path))return reply(404,{error:'unknown_publication'},origin);
  try{
    const upstream=await fetch('https://raw.githubusercontent.com/'+env.GITHUB_REPOSITORY+'/'+revision+'/public/'+path,{redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});
    if(!upstream.ok)return reply(upstream.status===404?404:502,{error:'publication_unavailable'},origin);
    return new Response(upstream.body,{headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});
  }catch{return reply(502,{error:'publication_unavailable'},origin);}
}
export default {
 fetch:relay,
 async scheduled(_event,env){console.log(JSON.stringify(await supervise(env)));}
};
