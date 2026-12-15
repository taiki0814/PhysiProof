import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import type { D1Database } from '@cloudflare/workers-types';
import { STARTER_TERRITORY_LIMITS, publishStarterTerritoriesSchema, starterPreviewSchema } from '@my-app/shared';
import { firebaseAuth } from '../middleware/auth';
import { prefectureBoundaries } from '../data/prefectureBoundaries';
import { parseRegion } from '../services/battleMapEngine';
import { clipStarterArea, listStarterTerritories,
  MAX_STARTER_TERRITORIES, validateStarterOutline } from '../services/starterTerritories';
import {selectStarterRoadOutlines} from '../services/starterRoadSelection';

type Env = {Bindings: {DB: D1Database}; Variables: {firebaseUser: {sub: string}}};

async function occupiedPersonalAreas(db: D1Database) {
  const {results} = await db.prepare(`SELECT COALESCE(geometry_json,area_polygon) AS geometry
    FROM territories WHERE team_id IS NULL UNION ALL SELECT geometry_json FROM starter_territories`).all<{geometry:string}>();
  return results.map(row=>parseRegion(row.geometry));
}

export const adminStarterTerritoryRoutes = new Hono<Env>()
  .use('*',firebaseAuth)
  .use('*',async(c,next)=>{
    if(!await c.env.DB.prepare("SELECT 1 FROM users WHERE id=? AND role='admin'").bind(c.get('firebaseUser').sub).first()) {
      return c.json({error:'管理者のみ初期領域を設定できます。'},403);
    }
    await next();
  })
  .get('/',async c=>c.json({
    territories:await listStarterTerritories(c.env.DB),
    prefectures:prefectureBoundaries.map(({code,name})=>({code,name})),
    limits:STARTER_TERRITORY_LIMITS,
  }))
  .post('/preview',zValidator('json',starterPreviewSchema),async c=>{
    const {prefecture,count,size}=c.req.valid('json');
    const occupied=await occupiedPersonalAreas(c.env.DB);
    return c.json(selectStarterRoadOutlines(prefecture,count,size,occupied));
  })
  .post('/',zValidator('json',publishStarterTerritoriesSchema),async c=>{
    const db=c.env.DB, userId=c.get('firebaseUser').sub;
    const {outlines}=c.req.valid('json');
    const world=await db.prepare('SELECT revision FROM territory_map_revision WHERE id=1').first<{revision:number}>();
    if(!world) return c.json({error:'地図の更新状態を確認できませんでした。'},503);
    const current=await listStarterTerritories(db);
    if(current.length+outlines.length>MAX_STARTER_TERRITORIES) return c.json({error:`初期領域は全国で${MAX_STARTER_TERRITORIES}件までです。`},409);
    const occupied=await occupiedPersonalAreas(db);
    const inserts:[string,string,number][]=[];
    for(const outline of outlines) {
      let validated;
      try { validated=validateStarterOutline(outline); }
      catch(error){return c.json({error:error instanceof Error?error.message:'境界を確認してください。'},400);}
      const {shape,squareMetres}=validated;
      if(occupied.some(existing=>clipStarterArea(existing,shape)!==undefined)) {
        return c.json({error:'既存の個人領域や初期領域と重なっています。候補を選び直してください。'},409);
      }
      occupied.push(shape);
      inserts.push([crypto.randomUUID(),JSON.stringify(shape.geometry),squareMetres]);
    }
    try {
      await db.batch([
        db.prepare(`UPDATE starter_territory_revision SET revision=CASE WHEN
          (SELECT revision FROM territory_map_revision WHERE id=1)=? AND
          EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin')
          THEN revision ELSE 0 END WHERE id=1`).bind(world.revision,userId),
        ...Array.from({length:Math.ceil(inserts.length/30)},(_,index)=>{
          const part=inserts.slice(index*30,index*30+30);
          return db.prepare(`INSERT INTO starter_territories(id,geometry_json,area_sqm) VALUES ${part.map(()=>'(?,?,?)').join(',')}`)
            .bind(...part.flat());
        }),
      ]);
    } catch(error) {
      console.error('Starter territory publish failed',error);
      return c.json({error:'公開できませんでした。地図を再読み込みして、既存の領域と公開件数をご確認ください。'},409);
    }
    return c.json({territories:await listStarterTerritories(db)},201);
  })
  .delete('/:id',async c=>{
    const result=await c.env.DB.prepare(`DELETE FROM starter_territories WHERE id=? AND
      EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin')`).bind(c.req.param('id'),c.get('firebaseUser').sub).run();
    return result.meta.changes?c.json({success:true}):c.json({error:'初期領域が見つかりません。'},404);
  });
