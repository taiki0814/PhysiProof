import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import type { D1Database } from '@cloudflare/workers-types';
import { publishStarterTerritoriesSchema, starterPreviewSchema, type StarterPoint } from '@my-app/shared';
import { firebaseAuth } from '../middleware/auth';
import { prefectureBoundaries } from '../data/prefectureBoundaries';
import { chooseChestPositions } from '../services/chestPlacement';
import { parseRegion } from '../services/battleMapEngine';
import { candidateStarterOutline, clipStarterArea, listStarterTerritories,
  MAX_STARTER_TERRITORIES, validateStarterOutline } from '../services/starterTerritories';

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
  }))
  .post('/preview',zValidator('json',starterPreviewSchema),async c=>{
    const {prefecture,count}=c.req.valid('json');
    const occupied=await occupiedPersonalAreas(c.env.DB);
    const outlines: StarterPoint[][]=[];
    for(const {latitude,longitude} of chooseChestPositions(prefecture,count*4)) {
      const outline=candidateStarterOutline(latitude,longitude);
      try {
        const {shape}=validateStarterOutline(outline);
        if(occupied.some(existing=>clipStarterArea(existing,shape)!==undefined)) continue;
        outlines.push(outline);
        occupied.push(shape);
        if(outlines.length===count)break;
      }catch { /* Skip unusable candidate positions, including edges of the coastline. */ }
    }
    return c.json({outlines});
  })
  .post('/',zValidator('json',publishStarterTerritoriesSchema),async c=>{
    const db=c.env.DB, userId=c.get('firebaseUser').sub;
    const {outlines}=c.req.valid('json');
    const world=await db.prepare('SELECT revision FROM territory_map_revision WHERE id=1').first<{revision:number}>();
    if(!world) return c.json({error:'地図の更新状態を確認できませんでした。'},503);
    const current=await listStarterTerritories(db);
    if(current.length+outlines.length>MAX_STARTER_TERRITORIES) return c.json({error:'初期領域は全国で64件までです。'},409);
    const occupied=await occupiedPersonalAreas(db);
    const inserts=[];
    for(const outline of outlines) {
      let validated;
      try { validated=validateStarterOutline(outline); }
      catch(error){return c.json({error:error instanceof Error?error.message:'境界を確認してください。'},400);}
      const {shape,squareMetres}=validated;
      if(occupied.some(existing=>clipStarterArea(existing,shape)!==undefined)) {
        return c.json({error:'既存の個人領域や初期領域と重なっています。候補を選び直してください。'},409);
      }
      occupied.push(shape);
      inserts.push(db.prepare('INSERT INTO starter_territories(id,geometry_json,area_sqm) VALUES(?,?,?)')
        .bind(crypto.randomUUID(),JSON.stringify(shape.geometry),squareMetres));
    }
    try {
      await db.batch([
        db.prepare(`UPDATE starter_territory_revision SET revision=CASE WHEN
          (SELECT revision FROM territory_map_revision WHERE id=1)=? AND
          EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin')
          THEN revision ELSE 0 END WHERE id=1`).bind(world.revision,userId),
        ...inserts,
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
