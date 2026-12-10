import {describe,it,expect} from 'vitest';
import {nativeRunStateSchema} from '@my-app/shared';
import {runCompletionMetrics} from './runCompletion';

const id='00000000-0000-4000-8000-000000000091';
const native=nativeRunStateSchema.parse({available:true,active:false,session_id:id,summary:null,error:null,
  route:[[35,139],[35.0001,139],[35.1,139]],distance_m:11.1,elapsed_seconds:120});

describe('authoritative run completion',()=>{
  it('keeps the Android accumulator and monotonic elapsed time across a GPS gap',()=>{
    // Drawing points across a rejected interval must not become extra distance on save.
    expect(runCompletionMetrics(native,id,{distance_m:11100,duration_sec:3600}))
      .toEqual({distance_m:11.1,duration_sec:120});
  });
  it('supports older Android snapshots without elapsed time',()=>{
    const {elapsed_seconds,...old}=native;
    expect(runCompletionMetrics(old,id,{distance_m:11100,duration_sec:140}))
      .toEqual({distance_m:11.1,duration_sec:140});
  });
  it('preserves browser-only completion',()=>{
    expect(runCompletionMetrics(null,id,{distance_m:720,duration_sec:300}))
      .toEqual({distance_m:720,duration_sec:300});
  });
  it('does not save a different session, an unfinished run or a failed finish',()=>{
    for(const invalid of [{...native,active:true},{...native,error:'offline'},{...native,session_id:null}])
      expect(()=>runCompletionMetrics(invalid,id,{distance_m:100,duration_sec:60})).toThrow();
  });
  it('retains valid native time but rejects invalid bridge time',()=>{
    expect(native.elapsed_seconds).toBe(120);
    expect(nativeRunStateSchema.safeParse({...native,elapsed_seconds:-1}).success).toBe(false);
    expect(nativeRunStateSchema.safeParse({...native,elapsed_seconds:NaN}).success).toBe(false);
  });
});
