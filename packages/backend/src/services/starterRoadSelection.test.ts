import {describe,it,expect} from 'vitest';
import {STARTER_TERRITORY_LIMITS,starterPreviewSchema,publishStarterTerritoriesSchema} from '@my-app/shared';
import {starterRoadLoops} from '../data/starterRoadLoops';
import {selectStarterRoadOutlines} from './starterRoadSelection';
import {validateStarterOutline,clipStarterArea} from './starterTerritories';
import {parseRegion} from './battleMapEngine';

describe('road-aligned starter selection',()=>{
  it('supports100 per request and rejects oversized batches and unsupported size choices',()=>{
    expect(starterPreviewSchema.parse({prefecture:'JP-13',count:100}).size).toBe('medium');
    expect(starterPreviewSchema.safeParse({prefecture:'JP-13',count:101}).success).toBe(false);
    expect(starterPreviewSchema.safeParse({prefecture:'JP-13',count:2,size:'invented'}).success).toBe(false);
    const p=[[35,139],[35.001,139],[35,139.001]];
    expect(publishStarterTerritoriesSchema.safeParse({outlines:Array(100).fill(p)}).success).toBe(true);
    expect(publishStarterTerritoriesSchema.safeParse({outlines:Array(101).fill(p)}).success).toBe(false);
  });
  it('has actual OSM loop outlines in all47 prefectures with bounded vertices and larger areas',()=>{
    expect(Object.keys(starterRoadLoops)).toHaveLength(47);
    for(const loops of Object.values(starterRoadLoops)){
      expect(loops.length).toBeGreaterThan(0);
      for(const [way,area,,,points] of loops){
        expect(Number.isSafeInteger(way)&&way>0).toBe(true);
        expect(area).toBeGreaterThanOrEqual(3000);
        expect(area).toBeLessThanOrEqual(STARTER_TERRITORY_LIMITS.maxAreaSqm);
        expect(points.length).toBeGreaterThanOrEqual(3);
        expect(points.length).toBeLessThanOrEqual(STARTER_TERRITORY_LIMITS.maxVertices);
      }
      // Cross-coastline and self-intersection guards also apply to generated polygons.
      expect(()=>validateStarterOutline(loops[0][4].map(p=>[p[0],p[1]]))).not.toThrow();
    }
  });
  it('returns100 distinct larger Tokyo outlines from the original geometry without overlap',()=>{
    const result=selectStarterRoadOutlines('JP-13',100,'medium',[],()=>.31);
    expect(result.outlines).toHaveLength(100);
    const source=new Set(starterRoadLoops['JP-13'].map(p=>JSON.stringify(p[4])));
    const regions=result.outlines.map(p=>parseRegion(JSON.stringify(p)));
    for(const [i,outline]of result.outlines.entries()){
      expect(source.has(JSON.stringify(outline))).toBe(true);
      expect(validateStarterOutline(outline).squareMetres).toBeGreaterThanOrEqual(9999);
      for(let j=0;j<i;j++)expect(clipStarterArea(regions[i],regions[j])).toBeUndefined();
    }
    expect(new Set(result.outlines.map(p=>JSON.stringify(p))).size).toBe(100);
  });
  it('excludes occupied areas and honours the selected size without synthetic fallback',()=>{
    const initial=selectStarterRoadOutlines('JP-13',5,'large',[],()=>.4);
    expect(initial.outlines.length).toBeGreaterThan(0);
    const occupied=initial.outlines.map(p=>parseRegion(JSON.stringify(p)));
    const next=selectStarterRoadOutlines('JP-13',10,'large',occupied,()=>.4);
    for(const p of next.outlines){
      expect(validateStarterOutline(p).squareMetres).toBeGreaterThanOrEqual(29999);
      for(const old of occupied)expect(clipStarterArea(old,parseRegion(JSON.stringify(p)))).toBeUndefined();
    }
    expect(selectStarterRoadOutlines('JP-00',100,'medium',[]).outlines).toEqual([]);
  });
});
