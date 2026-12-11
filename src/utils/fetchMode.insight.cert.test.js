// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {FETCH_MODES,getDatasetFetchMode,getFetchMode,setFetchMode} from './fetchMode.js';
import {publishSectionsDataSourceStatus,SECTIONS_DATA_SOURCES} from './sectionsDataSource.js';
describe('Insight preference and existing provider recovery are independent',()=>{
 afterEach(()=>{localStorage.removeItem('nw_fetch_mode');publishSectionsDataSourceStatus(null);});
 it('uses the saved Hybrid preference even after a Cloudflare failure receipt',()=>{
  setFetchMode(FETCH_MODES.HYBRID);
  publishSectionsDataSourceStatus({requested:SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW,effective:'unavailable',failed:true});
  expect(getDatasetFetchMode('insight')).toBe(FETCH_MODES.HYBRID);
  expect(getDatasetFetchMode('sections')).toBe(getFetchMode());
 });
 it('preserves explicit Live mode and other dataset routing',()=>{
  setFetchMode(FETCH_MODES.LIVE);
  expect(getDatasetFetchMode('insight')).toBe(FETCH_MODES.LIVE);
  expect(getDatasetFetchMode('market')).toBe(getFetchMode());
 });
});
