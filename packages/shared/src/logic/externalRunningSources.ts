import {RUNKEEPER_FILE_SOURCE} from '../schemas/external-running.schema';
const sources:Record<string,{name:string;color:string}>={
  'com.nike.plusgps':{name:'Nike Run Club',color:'#ffad65'},
  'com.fitnesskeeper.runkeeper.pro':{name:'Runkeeper',color:'#63d8ec'},
  [RUNKEEPER_FILE_SOURCE]:{name:'Runkeeper',color:'#63d8ec'},
  'file.gpx':{name:'その他のGPX',color:'#d7b4ff'},
  'com.garmin.android.apps.connectmobile':{name:'Garmin Connect',color:'#92b7ff'},
  'com.sec.android.app.shealth':{name:'Samsung Health',color:'#98e79b'},
  'com.strava':{name:'Strava',color:'#ff927c'},
  'com.google.android.apps.fitness':{name:'Google Fit',color:'#f4d77c'},
  'com.fitbit.FitbitMobile':{name:'Fitbit',color:'#83ddd0'},
};
export function externalRunningSource(id:string){
  return {...(Object.prototype.hasOwnProperty.call(sources,id)?sources[id]:{name:'その他のアプリ',color:'#d7b4ff'}),
    method:id===RUNKEEPER_FILE_SOURCE?'CSV取り込み':id==='file.gpx'?'GPX取り込み':'Health Connect',id};
}
