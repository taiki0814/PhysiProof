import {batteryExperimentSchema,type BatteryExperiment} from '@my-app/shared';

export function batteryResult(test:BatteryExperiment){
  if(!test.end)return null;
  const hours=(test.end.at-test.start.at)/3600000;
  const used=test.start.percent-test.end.percent;
  if(hours<=0)return{valid:false as const,reason:'終了時刻が開始時刻以前です。端末の時計を確認してください。'};
  if(test.chargingObserved||test.start.charging||test.end.charging)return{valid:false as const,reason:'充電が記録されているため消費率の比較対象から除外します。'};
  if(used<0)return{valid:false as const,reason:'残量が増加しています。充電や残量補正の影響があるため比較対象から除外します。'};
  return{valid:true as const,hours,used,perHour:used/hours,short:hours<0.5};
}
export function readBatteryExperiments(value:string|null):BatteryExperiment[]{
  try{const parsed=JSON.parse(value??'[]');if(!Array.isArray(parsed))return[];return parsed.slice(0,20).flatMap(item=>{const result=batteryExperimentSchema.safeParse(item);return result.success?[result.data]:[];});}catch{return[];}
}
