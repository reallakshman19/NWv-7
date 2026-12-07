const hour = 3600000;
const minute = 60000;
export const POLICY_VERSION = 'obs-r01.1';
// These are diagnostic defaults, not acquisition TTLs or user-facing gates.
// Cadence must be explicitly configured/observed: no guessed schedule for
// closed markets, optional sources or user-triggered operations.
export const DEFAULT_POLICY = Object.freeze({
  version: POLICY_VERSION, importance:'important', enabled:true,
  expectedIntervalMs:null, graceMs:0, staleAfterMs:null, expiredAfterMs:null,
  failureThreshold:3, prolongedOutageAfterMs:24*hour, recoverySuccessThreshold:1,
});
const registry = {
  sections:{importance:'essential',staleAfterMs:12*hour,expiredAfterMs:24*hour},
  breaking:{importance:'essential',expectedIntervalMs:15*minute,graceMs:15*minute,staleAfterMs:30*minute,expiredAfterMs:3*hour,prolongedOutageAfterMs:3*hour},
  main:{importance:'essential',staleAfterMs:12*hour,expiredAfterMs:24*hour},
  homeTimeline:{importance:'essential'},homeNewspaper:{importance:'essential'},
  insight:{importance:'essential',staleAfterMs:8*hour,expiredAfterMs:48*hour},
  upAhead:{importance:'important'}, civic:{importance:'essential',staleAfterMs:90*minute,expiredAfterMs:24*hour}, alerts:{importance:'essential'}, offers:{importance:'optional'},
  weather:{importance:'essential',staleAfterMs:4*hour,expiredAfterMs:12*hour},
  market:{importance:'essential'}, newspaper:{importance:'essential',staleAfterMs:48*hour},
  buzz:{importance:'essential'}, following:{importance:'important'}, planner:{importance:'essential'},
  settings:{importance:'essential'}, refresh:{importance:'important'}, qualityDashboard:{importance:'optional'},
  sourceHealth:{importance:'optional'}, application:{importance:'essential'}, diagnostics:{importance:'optional'},
};
export const MODULE_IDS = Object.freeze(Object.keys(registry));
const num = (v, fallback, min=0) => Number.isFinite(v)&&v>=min?v:fallback;
export function resolvePolicy(moduleId, override = {}) {
  const p = {...DEFAULT_POLICY,...(Object.hasOwn(registry,moduleId)?registry[moduleId]:{}),...override};
  return {
    version:typeof p.version==='string'?p.version:POLICY_VERSION,
    enabled:p.enabled!==false, importance:['essential','important','optional'].includes(p.importance)?p.importance:'important',
    expectedIntervalMs:num(p.expectedIntervalMs,null,minute),
    graceMs:num(p.graceMs,0), staleAfterMs:num(p.staleAfterMs,null,minute),
    expiredAfterMs:num(p.expiredAfterMs,null,minute),
    failureThreshold:Math.min(100,Math.floor(num(p.failureThreshold,3,1))),
    prolongedOutageAfterMs:num(p.prolongedOutageAfterMs,24*hour,minute),
    recoverySuccessThreshold:Math.min(20,Math.floor(num(p.recoverySuccessThreshold,1,1))),
  };
}
export const PAGE_DEPENDENCIES = Object.freeze({
  main:['main','sections','weather','breaking'], insight:['insight'], 'up-ahead':['upAhead','civic','alerts','offers'],
  weather:['weather'], markets:['market'], newspaper:['newspaper'], 'tech-social':['buzz','sections'],
  following:['following'], 'my-planner':['planner'], settings:['settings'], refresh:['refresh'],
  more:[], 'data-health':['diagnostics'],
});
// No inferred critical failure on a consumer just because an optional dependency
// failed. Producer-level incident and consumer-level impact stay distinct.
export const PAGE_OPTIONAL_DEPENDENCIES = Object.freeze({main:['weather','sections'],'up-ahead':['offers'],'tech-social':['sections']});
