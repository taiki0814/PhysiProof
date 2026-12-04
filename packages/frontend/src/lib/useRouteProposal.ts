import {useEffect,useRef,useState} from 'react';
import {routeProposalRequestSchema,routeProposalSchema,type RouteProposal} from '@my-app/shared';
import client from './hc';
export function useRouteProposal(userId:string|null,sessionId:string|null,tracking:boolean){
  const [proposal,setProposal]=useState<RouteProposal|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[cooldown,setCooldown]=useState(0);
  const epoch=useRef(0),controller=useRef<AbortController|null>(null),working=useRef(false),mounted=useRef(false),identity=useRef({userId,token:null as string|null});
  const previous=useRef({sessionId,tracking});
  const clear=()=>{epoch.current++;controller.current?.abort();controller.current=null;working.current=false;setBusy(false);setProposal(null);setError('');};
  useEffect(()=>{mounted.current=true;clear();setCooldown(0);identity.current={userId,token:localStorage.getItem('physiproof_access_token')};return()=>{mounted.current=false;epoch.current++;controller.current?.abort();};},[userId]);
  useEffect(()=>{const old=previous.current;if((old.tracking&&!tracking)||(old.sessionId&&old.sessionId!==sessionId))clear();previous.current={sessionId,tracking};},[sessionId,tracking]);
  useEffect(()=>{if(cooldown<=0)return;const step=cooldown>60?60:1,t=setTimeout(()=>setCooldown(n=>Math.max(0,n-step)),step*1000);return()=>clearTimeout(t);},[cooldown]);
  async function generate(distanceKm:number,consent:boolean){
    if(working.current||cooldown>0||tracking||!userId)return;
    const ticket=++epoch.current,owner={...identity.current},abort=new AbortController();controller.current=abort;working.current=true;setBusy(true);setError('');
    let timeout:ReturnType<typeof setTimeout>|undefined;
    const current=()=>mounted.current&&ticket===epoch.current&&owner.userId===identity.current.userId&&owner.token===localStorage.getItem('physiproof_access_token');
    try{
      if(!current())throw new Error('ログインが変更されました。画面を開き直してください。');
      if(!consent)throw new Error('位置情報の送信を確認してください。');
      if(!navigator.onLine)throw new Error('オンラインで生成してください。');
      if(!navigator.geolocation)throw new Error('この端末では現在地を取得できません。');
      const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(new Error('現在地を取得できません。位置情報の許可と受信状態を確認してください。')),{enableHighAccuracy:true,maximumAge:0,timeout:15000}));
      if(!current())return;
      if(!Number.isFinite(position.coords.accuracy)||position.coords.accuracy<0||position.coords.accuracy>100)throw new Error('現在地の精度が低いため生成できません。屋外で再取得してください。');
      const json=routeProposalRequestSchema.parse({start:[position.coords.latitude,position.coords.longitude],target_m:Math.round(distanceKm*1000),located_at_ms:Math.round(position.timestamp),location_consent:true});
      setCooldown(30);
      timeout=setTimeout(()=>abort.abort(),45000);
      const response=await client.api.running['route-proposal'].$post({json},{headers:{Authorization:`Bearer ${owner.token??''}`},init:{signal:abort.signal}});
      if(!current())return;
      if(!response.ok){const seconds=Number(response.headers.get('Retry-After'));if(Number.isFinite(seconds)&&seconds>0)setCooldown(Math.min(86400,Math.ceil(seconds)));const body=await response.json() as {error?:string};if(!current())return;throw new Error(body.error??'参考ルートを生成できませんでした。');}
      const value=routeProposalSchema.parse(await response.json());if(!current())return;setProposal(value);
    }catch(e){if(current())setError(abort.signal.aborted?'ルート生成がタイムアウトしました。時間を置いて再試行してください。':e instanceof Error?e.message:'ルート生成に失敗しました。');}
    finally{clearTimeout(timeout);if(mounted.current&&ticket===epoch.current){working.current=false;setBusy(false);controller.current=null;}}
  }
  return {proposal:identity.current.userId===userId?proposal:null,busy,error,cooldown,generate,clear};
}
export type RouteProposalModel=ReturnType<typeof useRouteProposal>;
