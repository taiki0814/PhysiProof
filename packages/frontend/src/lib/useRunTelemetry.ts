import {useEffect,useRef,useState} from 'react';
import {placeSharingSchema,runStepSummarySchema,type NativeRunState,type RunFix} from '@my-app/shared';
import client from './hc';
import {hasNativeRunBridge,nativeRunCommand} from './nativeRun';
import {foregroundRequests} from './foregroundRequests';
import {canRecordRunFix, isTemporaryRunStatus} from './onlineRunRecovery';

const cancelled = '計測の開始または終了を中止しました。';

export function createNativeRunStartup() {
  let pending: { id: string; posted: boolean } | null = null;

  function cancel(force = false) {
    const attempt = pending;
    pending = null;
    if ((attempt?.posted || force) && hasNativeRunBridge()) {
      void nativeRunCommand('cancel',attempt?.posted ? attempt.id : undefined).catch(() => {});
    }
  }

  async function start(id: string, highFrequency: boolean, onCapability: (available: boolean) => void, onActive: (state: NativeRunState) => void) {
    if (!hasNativeRunBridge()) return;
    if (pending) throw new Error('計測の開始を確認中です。');
    const attempt = { id, posted: false };
    pending = attempt;
    const checkPending = () => {
      if (pending !== attempt) throw new Error(cancelled);
    };
    try {
      const capability = await nativeRunCommand('capabilities');
      checkPending();
      onCapability(capability.available);
      if (!capability.available && !capability.background_supported) return;
      if (capability.active) throw new Error('別の走行を計測中です。');
      attempt.posted = true;
      await nativeRunCommand('start', id, highFrequency);
      for (let i = 0; i < 10; i++) {
        checkPending();
        const current = await nativeRunCommand('snapshot');
        checkPending();
        if (current.error) throw new Error(current.error);
        if (current.active && current.session_id === id) {
          onActive(current);
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      throw new Error('実測歩数の計測を開始できませんでした。');
    } catch (error) {
      if (pending !== attempt) throw new Error(cancelled);
      cancel();
      throw error;
    } finally {
      if (pending === attempt) pending = null;
    }
  }

  return { start, cancel, isPending: () => pending !== null };
}

export function useRunTelemetry(sessionId:string|null,isTracking:boolean,onNativeState:(state:NativeRunState)=>void,onFailure:(message:string)=>void,courseSelected=false,chestSelected=false){
  const [available,setAvailable]=useState(false),[nativeActive,setNativeActive]=useState(false),[state,setState]=useState<NativeRunState|null>(null);
  const [startup]=useState(createNativeRunStartup);
  const runGeneration=useRef(0);
  const active=useRef(false),finishing=useRef(false),fix=useRef<RunFix|null>(null),sequence=useRef(0);
  const webGap=useRef(0);
  const completed=useRef(false),lastPost=useRef(0),webFinish=useRef<(()=>Promise<void>)|null>(null);
  const callbacks=useRef({onNativeState,onFailure});callbacks.current={onNativeState,onFailure};
  useEffect(()=>{
    let live=true;
    const generation=runGeneration.current;
    if(hasNativeRunBridge())void nativeRunCommand('capabilities').then(s=>{
      if(live&&runGeneration.current===generation){setAvailable(s.available);active.current=s.active;setNativeActive(s.active);setState(s);}
    }).catch(()=>{});
    return()=>{live=false;startup.cancel();};
  },[startup]);
  async function start(id:string,highFrequency=courseSelected||chestSelected){
    if(startup.isPending())throw new Error('計測の開始を確認中です。');
    const generation=++runGeneration.current;
    sequence.current=0;fix.current=null;webGap.current=0;finishing.current=false;completed.current=false;lastPost.current=0;setState(null);
    await startup.start(id,highFrequency,setAvailable,current=>{active.current=true;setNativeActive(true);setState(current);});
    if(runGeneration.current!==generation)throw new Error(cancelled);
  }
  async function finish(){
    const generation=runGeneration.current;
    if(!active.current){
      finishing.current=true;
      try{
        await webFinish.current?.();
        if(runGeneration.current!==generation)throw new Error(cancelled);
        completed.current=true;
        return null;
      }finally{if(runGeneration.current===generation)finishing.current=false;}
    }
    finishing.current=true;
    try{
      const current=await nativeRunCommand('finish');
      if(runGeneration.current!==generation)throw new Error(cancelled);
      setState(current);active.current=false;setNativeActive(false);
      if(current.error)throw new Error(current.error);
      return current;
    }finally{if(runGeneration.current===generation){completed.current=true;finishing.current=false;}}
  }
  function cancel(){
    runGeneration.current++;
    // The service can already be active while the first capability snapshot is pending.
    startup.cancel(true);
    active.current=false;setNativeActive(false);fix.current=null;
    completed.current=true;finishing.current=false;
  }
  function restore(current:NativeRunState){
    active.current=current.active;setNativeActive(current.active);setAvailable(current.available);setState(current);
    completed.current=false;finishing.current=false;
    if(current.active)callbacks.current.onNativeState(current);
  }
  useEffect(()=>{
    if(!sessionId||!isTracking)return;
    let disposed=false,pending:object|null=null,sharing=courseSelected||chestSelected;
    const snapshots=foregroundRequests(()=>document.visibilityState!=='hidden');
    const id=sessionId;
    if(!active.current&&!sharing)void client.api.running.places.preferences.$get().then(async res=>{if(res.ok){sharing=placeSharingSchema.parse(await res.json()).sharing;if(sharing&&!disposed)void sample();}}).catch(()=>{});
    async function sample(final=false){
      if(disposed||completed.current||(!final&&finishing.current))return;
      const native=active.current;
      if (!native && !canRecordRunFix()) {
        if (final) throw new Error('接続が回復してから走行を終了してください。');
        return;
      }
      const ticket=native?snapshots.begin():0;
      if(ticket===null||(!native&&pending))return;
      const operation={};pending=operation;
      try{
        if(active.current){
          const current=await nativeRunCommand('snapshot');
          // A snapshot already in flight must not interpret normal finishing as a failure.
          if(disposed||finishing.current||!active.current||!snapshots.current(ticket))return;
          if(current.error||!current.active||current.session_id!==id)throw new Error(current.error||'実測歩数の計測が終了しました。この走行を再開してください。');
          setState(current);callbacks.current.onNativeState(current);
        }else if(sharing){
          const gap = webGap.current;
          const response=await client.api.running.sessions[':id'].telemetry.$post({param:{id},json:{sequence:sequence.current++,recorded_at_ms:Date.now(),source:'unavailable',steps:null,fix:gap ? null : fix.current}},{init:{signal:AbortSignal.timeout(8000)}});
          lastPost.current=Date.now();
          if (!final && isTemporaryRunStatus(response.status)) return;
          if(!response.ok&&((final&&(!chestSelected||courseSelected))||(courseSelected&&response.status!==429)))throw new Error('コースのオンライン照合が途切れました。再開して走行してください。');
          if(!response.ok&&response.status!==429&&!chestSelected)sharing=false;
          if(response.ok&&!disposed){
            if(webGap.current===gap)webGap.current=0;
            const summary=runStepSummarySchema.parse(await response.json());setState({available:false,active:true,session_id:id,summary,error:null,route:[],distance_m:0});
          }
        }
      }catch(error){
        if(native&&!snapshots.current(ticket))return;
        if(final && (!chestSelected || courseSelected))throw error;
        if(!disposed&&!finishing.current&&active.current){
          cancel();void client.api.running.sessions[':id'].$delete({param:{id}}).catch(()=>{});
          callbacks.current.onFailure(error instanceof Error?error.message:'計測が途切れました。');
        }
      }
      finally{if(native)snapshots.end(ticket);if(pending===operation)pending=null;}
    }
    const finalize=async()=>{
      const deadline=Date.now()+10000;
      while(pending){if(Date.now()>deadline)throw new Error('コース照合の完了を確認できません。');await new Promise(resolve=>setTimeout(resolve,100));}
      if(disposed)throw new Error('走行の照合が終了しました。');
      if(sharing){const delay=1600-(Date.now()-lastPost.current);if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));await sample(true);}
    };
    webFinish.current=finalize;
    const visibilityChanged=()=>{
      if(!active.current)return;
      snapshots.invalidate();pending=null;
      if(document.visibilityState!=='hidden')void sample();
    };
    document.addEventListener('visibilitychange',visibilityChanged);
    // Native service uploads independently while the WebView is asleep.
    const timer=setInterval(()=>void sample(),active.current?3000:chestSelected?4000:courseSelected?10000:20000);void sample();
    return()=>{disposed=true;snapshots.invalidate();clearInterval(timer);document.removeEventListener('visibilitychange',visibilityChanged);if(webFinish.current===finalize)webFinish.current=null;};
  },[sessionId,isTracking,nativeActive,courseSelected,chestSelected]);
  return{available,nativeActive,state,start,finish,cancel,restore,updateFix:(value:RunFix|null)=>{
    fix.current=value;
    if(value===null)webGap.current++;
  },
    resumeSequence:(value:number)=>{sequence.current=value;}};
}
