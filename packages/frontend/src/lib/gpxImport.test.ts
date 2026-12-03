import {describe,it,expect} from 'vitest';
import {prepareGpxSegments} from './gpxImport';
const now=Date.parse('2026-12-03T12:00:00Z');
const points=(count=100)=>Array.from({length:count},(_,i)=>({point:[35,139+i*.00001] as [number,number],time:now-7200000+i*1000}));
describe('GPX normalized geometry preparation',()=>{
  it('preserves bounded geometry with stable ids regardless of chosen source',async()=>{const input=[points()];const a=await prepareGpxSegments(input,'file.runkeeper',now),b=await prepareGpxSegments(input,'file.gpx',now);expect(a.route_id).toBe(b.route_id);expect(a.segments[0]).toEqual(input[0].map(p=>p.point));expect(a).toMatchObject({source_id:'file.runkeeper',original_points:100});});
  it('bounds large files to1000points, retains each segment endpoint and does not join segments',async()=>{const input=[points(10000),points(10000).map(p=>({...p,point:[p.point[0]+.01,p.point[1]] as [number,number],time:p.time+20000000}))];const a=await prepareGpxSegments(input,'file.runkeeper',now+30000000);expect(a.segments.flat().length).toBeLessThanOrEqual(1000);expect(a.segments).toHaveLength(2);input.forEach((s,i)=>{expect(a.segments[i][0]).toEqual(s[0].point);expect(a.segments[i].at(-1)).toEqual(s.at(-1)!.point);});});
  it('rejects too many points/segments, short/untimed/reversed/future/old/nonfinite geometry',async()=>{for(const input of [[],[points(25001)],Array.from({length:33},()=>points(2)),[[points()[0]]],[points().map(p=>({...p,time:NaN}))],[points().reverse()],[points().map(p=>({...p,time:now+1000}))],[points().map(p=>({...p,time:p.time-31*86400000}))],[points().map(p=>({...p,point:[Infinity,139] as [number,number]}))]])await expect(prepareGpxSegments(input,'file.runkeeper',now)).rejects.toThrow();});
  it('rejects invalid coordinates and GPS gaps rather than inventing connecting routes',async()=>{await expect(prepareGpxSegments([[{point:[35,139],time:now-7200000},{point:[36,140],time:now-3600000}]],'file.runkeeper',now)).rejects.toThrow();await expect(prepareGpxSegments([points().map(p=>({...p,point:[91,p.point[1]] as [number,number]}))],'file.runkeeper',now)).rejects.toThrow();});
});

