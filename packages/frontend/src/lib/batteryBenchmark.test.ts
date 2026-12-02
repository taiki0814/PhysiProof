import {describe,it,expect} from 'vitest';
import type {BatteryExperiment} from '@my-app/shared';
import {batteryResult,readBatteryExperiments} from './batteryBenchmark';
const test:BatteryExperiment={id:'728b42b4-a58c-4d56-a9d8-4097bbd7ea98',app:'foope',device:'synthetic',conditions:'fixture',start:{at:1000,percent:80,charging:false,source:'manual'},end:{at:1801000,percent:76,charging:false,source:'manual'},chargingObserved:false};
describe('whole-device battery comparison',()=>{
  it('normalizes percentage points over elapsed wall time including suspended time',()=>expect(batteryResult(test)).toEqual({valid:true,hours:.5,used:4,perHour:8,short:false}));
  it('does not estimate unfinished experiments',()=>expect(batteryResult({...test,end:null})).toBeNull());
  it.each([0,-1])('rejects elapsed time %s',delta=>expect(batteryResult({...test,end:{...test.end!,at:test.start.at+delta}})?.valid).toBe(false));
  it('excludes observed intermediate charging',()=>expect(batteryResult({...test,chargingObserved:true})?.valid).toBe(false));
  it('excludes endpoint charging',()=>expect(batteryResult({...test,end:{...test.end!,charging:true}})?.valid).toBe(false));
  it('rejects rising battery instead of negative consumption',()=>expect(batteryResult({...test,end:{...test.end!,percent:81}})?.valid).toBe(false));
  it('marks short windows as reference',()=>expect(batteryResult({...test,end:{...test.end!,at:601000}})).toMatchObject({valid:true,short:true}));
  it('preserves zero consumption without claiming battery life',()=>expect(batteryResult({...test,end:{...test.end!,percent:80}})).toMatchObject({valid:true,used:0,perHour:0}));
  it('loads only valid bounded records and handles corrupt local storage',()=>{expect(readBatteryExperiments('{bad')).toEqual([]);expect(readBatteryExperiments('{}')).toEqual([]);expect(readBatteryExperiments(JSON.stringify([test,{...test,start:{...test.start,percent:101}}]))).toEqual([test]);expect(readBatteryExperiments(JSON.stringify(Array(30).fill(test)))).toHaveLength(20);});
});
