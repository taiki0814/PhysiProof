import {EXTERNAL_ROUTE_MASK_METERS,type ExternalRoutePoint,type ExternalRouteGeometry} from '../schemas/external-route.schema';
const radians=(v:number)=>v*Math.PI/180;
export function externalRouteMeters(a:ExternalRoutePoint,b:ExternalRoutePoint){
  const x=Math.sin(radians(b[0]-a[0])/2)**2+Math.cos(radians(a[0]))*Math.cos(radians(b[0]))*Math.sin(radians(b[1]-a[1])/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(Math.max(0,1-x)));
}
export function externalRouteDistance(segments:ExternalRouteGeometry){return segments.reduce((sum,s)=>sum+s.slice(1).reduce((n,p,i)=>n+externalRouteMeters(s[i],p),0),0);}
// Reject discontinuities instead of drawing long lines across missing GPS.
export function validExternalRoute(segments:ExternalRouteGeometry){return segments.every(s=>s.slice(1).every((p,i)=>externalRouteMeters(s[i],p)<=2000));}
function crossesMask(a:ExternalRoutePoint,b:ExternalRoutePoint,center:ExternalRoutePoint){
  // Small local segments (<=2km). Reject dateline discontinuity conservatively.
  if(Math.abs(a[1]-b[1])>180)return true;
  const scale=111195,cos=Math.cos(radians(center[0]));
  const xy=(p:ExternalRoutePoint)=>[(((p[1]-center[1]+540)%360)-180)*scale*cos,(p[0]-center[0])*scale];
  const p=xy(a),q=xy(b),dx=q[0]-p[0],dy=q[1]-p[1],d=dx*dx+dy*dy;
  const t=d?Math.max(0,Math.min(1,-(p[0]*dx+p[1]*dy)/d)):0;
  // Extra10m margin covers local projection approximation; no boundary interpolation.
  return Math.hypot(p[0]+t*dx,p[1]+t*dy)<=EXTERNAL_ROUTE_MASK_METERS+10;
}
export function maskExternalRoute(segments:ExternalRouteGeometry):ExternalRouteGeometry{
  const centers=segments.flatMap(s=>[s[0],s[s.length-1]]),result:ExternalRouteGeometry=[];
  for(const s of segments){let part:ExternalRoutePoint[]=[];
    for(let i=1;i<s.length;i++){
      const a=s[i-1],b=s[i];
      if(centers.some(c=>crossesMask(a,b,c))){if(part.length>=2)result.push(part);part=[];}
      else{if(!part.length)part.push(a);part.push(b);}
    }
    if(part.length>=2)result.push(part);
  }
  // A highly fragmented route is private-only, never truncate and reconnect it.
  return result.length<=32?result:[];
}
export function externalRouteBounds(segments:ExternalRouteGeometry){
  const points=segments.flat();return {south:Math.min(...points.map(p=>p[0])),north:Math.max(...points.map(p=>p[0])),west:Math.min(...points.map(p=>p[1])),east:Math.max(...points.map(p=>p[1]))};
}
