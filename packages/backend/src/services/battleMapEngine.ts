import { area } from '@turf/area';
import { union } from '@turf/union';
import { difference } from '@turf/difference';
import { feature, featureCollection, polygon } from '@turf/helpers';
import type { Feature, Polygon, MultiPolygon, Position } from 'geojson';
import type { BattleSpot } from '@my-app/shared';
import { territoryGeometrySchema } from '@my-app/shared';

export type Region = Feature<Polygon | MultiPolygon>;
export type MapRow = { territory_id: string; team_id: string; geometry_json: string; area_sqm: number };
export type MapEvent = { id: number; kind: 'territory' | 'capture'; territory_id: string | null; team_id: string | null; user_id: string | null; geometry_json: string | null; area_sqm: number; recorded_at: string; expiry?:boolean };
export type MapRules = { starts_at: string; ends_at: string; planned_ends_at?: string|null; map_mode: 'shared' | 'isolated'; spot_holding_multiplier: number; spot_capture_points: number; holding_points_per_1000_sqm_full_period: number; territory_lifetime_hours?:number|null };
export type MapRosterMember = {user_id:string;team_id:string;admitted_at?:string};
export type ChestBuffEvent = {team_id:string;boost_percent:number;starts_at:string;ends_at:string};
function eligibleAt(roster:MapRosterMember[], teamId:string, userId:string|null, at:number) {
  return roster.some(member=>member.team_id===teamId&&member.user_id===userId&&(!member.admitted_at||timestamp(member.admitted_at)<=at));
}
export function timestamp(value: string) { return Date.parse(value.includes('T') ? value : value.replace(' ', 'T') + 'Z'); }

export function parseRegion(raw: string): Region {
  const data = JSON.parse(raw);
  if (data?.type === 'Polygon' || data?.type === 'MultiPolygon') return feature(territoryGeometrySchema.parse(data)) as Region;
  if (!Array.isArray(data) || data.length < 3) throw new Error('領域の座標が不正です。');
  const ring = data.map((p: unknown) => {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) throw new Error('領域の座標が不正です。');
    return [p[1], p[0]];
  });
  if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) ring.push(ring[0]);
  return polygon([ring]);
}
export function mergeRegions(regions: Region[]): Region | null {
  if (!regions.length) return null;
  return regions.length === 1 ? regions[0] : union(featureCollection(regions));
}
export function subtractRegion(source: Region, mask: Region | null): Region | null {
  return mask ? difference(featureCollection([source, mask])) : source;
}
export function components(region: Region): Region[] {
  return region.geometry.type === 'Polygon' ? [region] : region.geometry.coordinates.map(rings => polygon(rings));
}
// Strict interior containment, including holes: boundary points are not captured.
function insideRing(point: Position, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    const cross = (point[0] - a[0]) * (b[1] - a[1]) - (point[1] - a[1]) * (b[0] - a[0]);
    if (Math.abs(cross) < 1e-14 && point[0] >= Math.min(a[0], b[0]) && point[0] <= Math.max(a[0], b[0]) && point[1] >= Math.min(a[1], b[1]) && point[1] <= Math.max(a[1], b[1])) return false;
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export function contains(region: Region, lat: number, lng: number): boolean {
  return components(region).some(part => {
    const rings = part.geometry.coordinates as Position[][];
    if (!insideRing([lng, lat], rings[0])) return false;
    // Hole boundary is excluded too (a small cross product check covers its edge).
    return !rings.slice(1).some(ring => insideRing([lng, lat], ring) || ring.some((a, i) => {
      const b = ring[(i + 1) % ring.length];
      return Math.abs((lng - a[0]) * (b[1] - a[1]) - (lat - a[1]) * (b[0] - a[0])) < 1e-14 && lng >= Math.min(a[0], b[0]) && lng <= Math.max(a[0], b[0]) && lat >= Math.min(a[1], b[1]) && lat <= Math.max(a[1], b[1]);
    }));
  });
}

/** A capture refreshes only its footprint. Older stolen pieces never reappear. */
function expiringEvents(rules:MapRules,events:MapEvent[],participants:string[],roster:MapRosterMember[],until:number):MapEvent[]{
  type Fragment={team:string;shape:Region;expires:number};
  const fragments=new Map<string,Fragment>(),output:MapEvent[]=[];
  const start=timestamp(rules.starts_at),end=timestamp(rules.ends_at),lifetime=rules.territory_lifetime_hours!*3600000;
  let sequence=0;
  const emit=(id:string,team:string,shape:Region|null,time:number,expiry=false)=>output.push({id:++sequence,kind:'territory',territory_id:id,team_id:team,user_id:null,geometry_json:shape?JSON.stringify(shape.geometry):null,area_sqm:shape?area(shape):0,recorded_at:new Date(time).toISOString(),expiry});
  function expireThrough(time:number){
    const due=[...fragments].filter(([,f])=>f.expires<=time).sort((a,b)=>a[1].expires-b[1].expires);
    for(const [id,fragment] of due){emit(id,fragment.team,null,fragment.expires,true);fragments.delete(id);}
  }
  for(const event of [...events].sort((a,b)=>timestamp(a.recorded_at)-timestamp(b.recorded_at)||a.id-b.id)){
    const time=timestamp(event.recorded_at);
    if(!Number.isFinite(time))throw new Error('Invalid map event timestamp');
    if(event.kind!=='capture'||!event.geometry_json||!event.team_id||!participants.includes(event.team_id)||!eligibleAt(roster,event.team_id,event.user_id,time)||time<start||time>=end||time>until)continue;
    expireThrough(time);
    const incoming=parseRegion(event.geometry_json);
    for(const [id,fragment] of fragments){
      const rest=subtractRegion(fragment.shape,incoming);
      emit(id,fragment.team,rest,time);
      if(rest)fragments.set(id,{...fragment,shape:rest});else fragments.delete(id);
    }
    const id=`lease:${event.id}`;
    fragments.set(id,{team:event.team_id,shape:incoming,expires:time+lifetime});emit(id,event.team_id,incoming,time);
    output.push({...event,id:++sequence});
  }
  expireThrough(until);
  return output;
}

/** Read-only, immutable event replay. Captures and holding stop exactly at ends_at. */
export function replayBattleMap(
  rules: MapRules, baseline: MapRow[], events: MapEvent[], spots: Pick<BattleSpot, 'id' | 'latitude' | 'longitude'>[],
  participants: string[], roster: MapRosterMember[], nowMs: number, chestBuffs:ChestBuffEvent[] = [],
) {
  const start = timestamp(rules.starts_at), end = timestamp(rules.ends_at);
  const until = Math.max(start, Math.min(end, nowMs));
  if(rules.map_mode==='isolated'&&rules.territory_lifetime_hours!=null){
    if(!Number.isFinite(rules.territory_lifetime_hours)||rules.territory_lifetime_hours<=0)throw new Error('Invalid territory lifetime');
    events=nowMs<start?[]:expiringEvents(rules,events,participants,roster,until);baseline=[];
  }
  const current = new Map<string, MapRow>(baseline.map(r => [r.territory_id, r]));
  const baselineArea = new Map<string, number>();
  const baselineGeometry = new Map<string, Region | null>();
  const originals = new Map<string, Region[]>();
  for (const row of baseline) {
    baselineArea.set(row.team_id, (baselineArea.get(row.team_id) ?? 0) + row.area_sqm);
    const rows = originals.get(row.team_id) ?? []; rows.push(parseRegion(row.geometry_json)); originals.set(row.team_id, rows);
  }
  for (const [team, regions] of originals) baselineGeometry.set(team, mergeRegions(regions));
  const liveSpots: BattleSpot[] = spots.map(s => ({ ...s, owner_team_id: null, first_capture_team_ids: [] }));
  const integrals = new Map(participants.map(team => [team, { base: 0, bonus: 0, chest:0 }]));
  let cursor = start;
  let teamRegions = new Map<string, Region | null>();
  let teamAreas = new Map<string, number>();
  function refresh() {
    const groups = new Map<string, Region[]>(); teamAreas = new Map();
    for (const row of current.values()) {
      teamAreas.set(row.team_id, (teamAreas.get(row.team_id) ?? 0) + row.area_sqm);
      const group = groups.get(row.team_id) ?? []; group.push(parseRegion(row.geometry_json)); groups.set(row.team_id, group);
    }
    teamRegions = new Map([...groups].map(([team, shapes]) => [team, mergeRegions(shapes)]));
  }
  function buffArea(team: string) {
    const region = teamRegions.get(team);
    if (!region) return 0;
    let sqm = 0;
    for (const component of components(region)) {
      if (!liveSpots.some(s => s.owner_team_id === team && contains(component, s.latitude, s.longitude))) continue;
      const fresh = subtractRegion(component, baselineGeometry.get(team) ?? null);
      if (fresh) sqm += area(fresh);
    }
    // Shared-world losses elsewhere must still offset gains. No old area bonus,
    // and buffed area can never exceed positive team-wide net growth.
    return Math.min(sqm, Math.max(0, (teamAreas.get(team) ?? 0) - (baselineArea.get(team) ?? 0)));
  }
  // Merge buff starts/expiries into the immutable replay clock once, rather
  // than scanning every earned buff for every territory event and every team.
  const buffChanges=chestBuffs.flatMap(buff=>{
    const from=Math.max(start,timestamp(buff.starts_at)),to=Math.min(end,timestamp(buff.ends_at));
    if(!participants.includes(buff.team_id)||!Number.isFinite(from)||!Number.isFinite(to)||to<=from||!Number.isInteger(buff.boost_percent)||buff.boost_percent<1||buff.boost_percent>20)return [];
    return [{at:from,team:buff.team_id,percent:buff.boost_percent,delta:1},{at:to,team:buff.team_id,percent:buff.boost_percent,delta:-1}];
  }).sort((a,b)=>a.at-b.at);
  const counts=new Map(participants.map(team=>[team,new Array<number>(21).fill(0)]));
  const boosts=new Map(participants.map(team=>[team,0]));
  let buffIndex=0;
  function advance(time: number) {
    const metrics=participants.map(team=>({team,net:Math.max(0,(teamAreas.get(team)??0)-(baselineArea.get(team)??0)),spotted:buffArea(team)}));
    const spotBoost=rules.spot_holding_multiplier-1;
    const integrate=(to:number)=>{
      const seconds=Math.max(0,to-cursor)/1000;
      for(const {team,net,spotted} of metrics){
        const integral=integrals.get(team)!,boost=boosts.get(team)!;
        integral.base+=net*seconds;
        integral.bonus+=spotted*seconds*spotBoost;
        integral.chest+=Math.max(0,net*boost-spotted*Math.min(spotBoost,boost))*seconds;
      }
      cursor=to;
    };
    while(buffIndex<buffChanges.length&&buffChanges[buffIndex].at<=time){
      const change=buffChanges[buffIndex++];integrate(change.at);
      const teamCounts=counts.get(change.team)!;teamCounts[change.percent]+=change.delta;
      let strongest=20;while(strongest>0&&!teamCounts[strongest])strongest--;
      boosts.set(change.team,strongest/100);
    }
    integrate(time);
  }
  refresh();
  for (const event of [...events].sort((a, b) => timestamp(a.recorded_at) - timestamp(b.recorded_at) || a.id - b.id)) {
    const time = timestamp(event.recorded_at);
    if (nowMs < start || time < start || time > end || (time===end&&!event.expiry) || time > until) continue;
    if (!Number.isFinite(time)) throw new Error('Invalid map event timestamp');
    advance(time);
    if (event.kind === 'territory' && event.territory_id) {
      if (event.geometry_json && event.team_id && event.area_sqm > 0) current.set(event.territory_id, { territory_id: event.territory_id, team_id: event.team_id, geometry_json: event.geometry_json, area_sqm: event.area_sqm });
      else current.delete(event.territory_id);
      refresh();
    } else if (event.kind === 'capture' && event.geometry_json) {
      const footprint = parseRegion(event.geometry_json);
      const eligible = event.team_id && participants.includes(event.team_id) && eligibleAt(roster,event.team_id,event.user_id,time);
      for (const spot of liveSpots) {
        if (contains(footprint, spot.latitude, spot.longitude)) {
          const actual = event.team_id ? teamRegions.get(event.team_id) : null;
          spot.owner_team_id = eligible && actual && contains(actual, spot.latitude, spot.longitude) ? event.team_id : null;
          if (spot.owner_team_id && !spot.first_capture_team_ids.includes(spot.owner_team_id)) spot.first_capture_team_ids.push(spot.owner_team_id);
        } else if (spot.owner_team_id) {
          const actual = teamRegions.get(spot.owner_team_id);
          if (!actual || !contains(actual, spot.latitude, spot.longitude)) spot.owner_team_id = null;
        }
      }
    }
  }
  advance(until);
  for (const spot of liveSpots) if (spot.owner_team_id) {
    const actual = teamRegions.get(spot.owner_team_id);
    if (!actual || !contains(actual, spot.latitude, spot.longitude)) spot.owner_team_id = null;
  }
  const scheduledEnd=rules.planned_ends_at?timestamp(rules.planned_ends_at):end;
  const coefficient = rules.holding_points_per_1000_sqm_full_period / ((scheduledEnd - start) / 1000) / 1000;
  const scores = new Map(participants.map(team => {
    const integral = integrals.get(team)!;
    const captures = liveSpots.filter(s => s.first_capture_team_ids.includes(team)).length;
    return [team, { territory_delta_sqm: (teamAreas.get(team) ?? 0) - (baselineArea.get(team) ?? 0), holding_area_sqm_seconds: integral.base, holding_points: integral.base * coefficient, holding_bonus_points: integral.bonus * coefficient, chest_bonus_points:integral.chest*coefficient, spot_capture_points: captures * rules.spot_capture_points, captured_spots: captures }];
  }));
  const territories = [...teamRegions].flatMap(([team, shape]) => shape ? components(shape).map((part, i) => ({
    id: `${team}:${i}`, team_id: team, geometry: part.geometry, area_sqm: area(part),
    buffed: liveSpots.some(s => s.owner_team_id === team && contains(part, s.latitude, s.longitude)) && !!subtractRegion(part, baselineGeometry.get(team) ?? null),
  })) : []);
  return { scores, territories, spots: liveSpots };
}
