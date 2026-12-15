import type { D1Database } from '@cloudflare/workers-types';
import { area } from '@turf/area';
import { STARTER_TERRITORY_LIMITS, territoryGeometrySchema, type StarterPoint, type StarterTerritory } from '@my-app/shared';
import { parseRegion, subtractRegion, type Region } from './battleMapEngine';
import { metresBetween } from './battleSpots';
import { findPrefecture, withinPrefecture } from './prefectureSpots';

type Row = { id: string; geometry_json: string; area_sqm: number; created_at: string };
type Revision = { revision: number };
export const MAX_STARTER_TERRITORIES = STARTER_TERRITORY_LIMITS.maxPublished;

export function starterRevision(db: D1Database) {
  return db.prepare('SELECT revision FROM starter_territory_revision WHERE id=1').first<Revision>();
}

export function guardStarterRevision(db: D1Database, revision: number) {
  // The CHECK constraint aborts the whole D1 batch if another write changed the geometry.
  return db.prepare('UPDATE starter_territory_revision SET revision=CASE WHEN revision=? THEN revision ELSE 0 END WHERE id=1').bind(revision);
}

export async function listStarterTerritories(db: D1Database): Promise<StarterTerritory[]> {
  const { results } = await db.prepare(
    'SELECT id, geometry_json, area_sqm, created_at FROM starter_territories ORDER BY created_at, id',
  ).all<Row>();
  return results.map(({ geometry_json, ...row }) => ({ ...row, geometry: territoryGeometrySchema.parse(JSON.parse(geometry_json)) }));
}

const orientation = (a: StarterPoint, b: StarterPoint, c: StarterPoint) =>
  (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
function edgesCross(a: StarterPoint, b: StarterPoint, c: StarterPoint, d: StarterPoint) {
  const boxesOverlap = [0,1].every(i =>
    Math.max(Math.min(a[i],b[i]),Math.min(c[i],d[i])) <= Math.min(Math.max(a[i],b[i]),Math.max(c[i],d[i])));
  return boxesOverlap && orientation(a,b,c)*orientation(a,b,d)<=0 && orientation(c,d,a)*orientation(c,d,b)<=0;
}

export function validateStarterOutline(points: StarterPoint[]) {
  if (new Set(points.map(point => point.join(','))).size !== points.length) throw new Error('境界の頂点が重複しています。');
  const region = findPrefecture(...points[0]);
  for (const [i, point] of points.entries()) {
    const next = points[(i+1)%points.length];
    const midpoint: StarterPoint = [(point[0]+next[0])/2, (point[1]+next[1])/2];
    if (!region || !withinPrefecture(region,...point) || !withinPrefecture(region,...midpoint)) {
      throw new Error('同じ都道府県内の陸上に境界を配置してください。');
    }
    for (let j=i+1; j<points.length; j++) {
      const other = points[j];
      if (metresBetween({latitude:point[0],longitude:point[1]},{latitude:other[0],longitude:other[1]})>STARTER_TERRITORY_LIMITS.maxWidthM) {
        throw new Error('境界の幅は1,500m以内にしてください。');
      }
      if (j!==i+1 && !(i===0&&j===points.length-1) && edgesCross(point,next,other,points[(j+1)%points.length])) {
        throw new Error('交差しない順番で境界を描いてください。');
      }
    }
  }
  const shape = parseRegion(JSON.stringify(points));
  const squareMetres = area(shape);
  if (squareMetres<100 || squareMetres>STARTER_TERRITORY_LIMITS.maxAreaSqm) throw new Error('面積は100〜1,000,000㎡にしてください。');
  return { shape, squareMetres };
}

export function starterRegionBounds(shape: Region) {
  const coordinates = shape.geometry.type==='Polygon' ? shape.geometry.coordinates.flat() : shape.geometry.coordinates.flat(2);
  let west=Infinity, south=Infinity, east=-Infinity, north=-Infinity;
  for (const [lng,lat] of coordinates) {
    west=Math.min(west,lng);south=Math.min(south,lat);east=Math.max(east,lng);north=Math.max(north,lat);
  }
  return {west,south,east,north};
}

export function clipStarterArea(existing: Region, capture: Region) {
  const a=starterRegionBounds(existing), b=starterRegionBounds(capture);
  if(a.west>=b.east||a.east<=b.west||a.south>=b.north||a.north<=b.south) return undefined;
  const remaining=subtractRegion(existing,capture);
  if (remaining && area(existing)-area(remaining)<0.1) return undefined;
  return remaining;
}

export async function starterCaptureStatements(db: D1Database, capture: Region) {
  const revision = await starterRevision(db);
  if (!revision) throw new Error('Starter territory revision is missing');
  const patches = [guardStarterRevision(db,revision.revision)];
  const updates:{id:string;geometry:string;area:number}[]=[],deletes:string[]=[];
  for (const entry of await listStarterTerritories(db)) {
    const remaining = clipStarterArea({type:'Feature',properties:{},geometry:entry.geometry},capture);
    if(remaining===undefined) continue;
    const squareMetres=remaining?area(remaining):0;
    if(remaining&&squareMetres>=0.1)updates.push({id:entry.id,geometry:JSON.stringify(remaining.geometry),area:squareMetres});
    else deletes.push(entry.id);
  }
  // At most100 bindings per statement, even if one run crosses every starter area.
  for(let i=0;i<updates.length;i+=20){
    const part=updates.slice(i,i+20),cases=part.map(()=> 'WHEN ? THEN ?').join(' ');
    patches.push(db.prepare(`UPDATE starter_territories SET geometry_json=CASE id ${cases} END,
      area_sqm=CASE id ${cases} END WHERE id IN (${part.map(()=>'?').join(',')})`)
      .bind(...part.flatMap(p=>[p.id,p.geometry]),...part.flatMap(p=>[p.id,p.area]),...part.map(p=>p.id)));
  }
  for(let i=0;i<deletes.length;i+=90){
    const part=deletes.slice(i,i+90);
    patches.push(db.prepare(`DELETE FROM starter_territories WHERE id IN (${part.map(()=>'?').join(',')})`).bind(...part));
  }
  return patches;
}
