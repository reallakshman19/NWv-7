import {describe,it,expect,vi,beforeEach} from 'vitest';
const mocks=vi.hoisted(()=>({begin:vi.fn(),record:vi.fn(),classify:vi.fn(),link:vi.fn(),inherit:vi.fn()}));
vi.mock('../diagnosticsStore.js',()=>({beginOperation:mocks.begin,recordOperation:mocks.record}));
vi.mock('./weatherReceipt.js',()=>({modelPayloadReceipt:mocks.classify}));
vi.mock('./resultTrace.js',()=>({linkResult:mocks.link,inheritResultTrace:mocks.inherit,resultTrace:()=>null}));
import {beginWeatherObservation,observeWeatherResult,observeWeatherCoverage,observeWeatherModel} from './weatherObservation.js';
import {publishWeatherDelivery,retainedWeatherDelivery} from './weatherDelivery.js';
import {createWeatherScopeResolver} from './weatherScope.js';
beforeEach(()=>{vi.resetAllMocks();});
describe('weather telemetry isolation',()=>{
 it('never replaces a successful forecast if diagnostic start or completion throws',()=>{const value={current:{temp:25}};mocks.begin.mockImplementation(()=>{throw Error('start');});expect(observeWeatherResult(beginWeatherObservation('muscat',{}),value)).toBe(value);mocks.begin.mockReturnValue(()=>{throw Error('settle');});mocks.link.mockImplementation(()=>{throw Error('link');});expect(observeWeatherResult(beginWeatherObservation('muscat',{}),value)).toBe(value);});
 it('receipt classification and coverage errors stay advisory',()=>{mocks.begin.mockReturnValue(vi.fn());mocks.classify.mockImplementation(()=>{throw Error('classify');});expect(()=>observeWeatherModel(beginWeatherObservation('muscat',{}),{},200)).not.toThrow();expect(()=>observeWeatherCoverage('muscat',null,['ecmwf'],{})).not.toThrow();});
 it('consumer publication and trace cloning cannot throw from telemetry',()=>{const value={current:{temp:25}};mocks.record.mockImplementation(()=>{throw Error('record');});mocks.inherit.mockImplementation(()=>{throw Error('inherit');});expect(()=>publishWeatherDelivery('muscat',value)).not.toThrow();expect(retainedWeatherDelivery(value)).toEqual({...value,sourceMode:'cache',isStale:true});});
 it('bounds anonymous identities without collapsing overflow into default',()=>{const resolve=createWeatherScopeResolver();expect(resolve('Muscat')).toBe('muscat');expect(resolve('')).toBeNull();for(let i=0;i<32;i++)expect(resolve('private-location-'+i)).toBe('custom-'+(i+1));expect(resolve('private-overflow')).toBeNull();expect(resolve('private-location-0')).toBe('custom-1');expect(()=>beginWeatherObservation(null,{})(()=>{throw Error('unused');})).not.toThrow();expect(mocks.begin).not.toHaveBeenCalled();});
});
