import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import type { D1Database } from '@cloudflare/workers-types';
import { STARTER_TERRITORY_LIMITS, STARTER_NATIONWIDE_COUNT, starterPopulateSchema, publishStarterTerritoriesSchema, starterPreviewSchema } from '@my-app/shared';
import { firebaseAuth } from '../middleware/auth';
import { prefectureBoundaries } from '../data/prefectureBoundaries';
import { listStarterTerritories } from '../services/starterTerritories';
import {occupiedStarterAreas,publishStarterAreas,readStarterPublicationState,StarterPublishError} from '../services/starterPublication';
import {starterSupplements} from '../services/starterSupplements';
import {selectStarterRoadOutlines} from '../services/starterRoadSelection';

type Env = {Bindings: {DB: D1Database}; Variables: {firebaseUser: {sub: string}}};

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
    const occupied=await occupiedStarterAreas(c.env.DB);
    return c.json(selectStarterRoadOutlines(prefecture,count,size,occupied,Math.random,await starterSupplements(c.env.DB,prefecture)));
  })
  .get('/population/:id',async c=>{
    const {results}=await c.env.DB.prepare('SELECT prefecture_code,added_count FROM starter_population_batches WHERE operation_id=? ORDER BY prefecture_code').bind(c.req.param('id')).all<{prefecture_code:string;added_count:number}>();
    return c.json({completed:results});
  })
  .post('/populate',zValidator('json',starterPopulateSchema),async c=>{
    const db=c.env.DB,{operation_id,prefecture}=c.req.valid('json');
    const receipt=()=>db.prepare('SELECT added_count FROM starter_population_batches WHERE operation_id=? AND prefecture_code=?').bind(operation_id,prefecture).first<{added_count:number}>();
    if(await receipt())return c.json({added:STARTER_NATIONWIDE_COUNT,already_done:true});
    const snapshot=await readStarterPublicationState(db);
    const {outlines}=selectStarterRoadOutlines(prefecture,STARTER_NATIONWIDE_COUNT,'medium',snapshot.occupied,Math.random,await starterSupplements(db,prefecture));
    if(outlines.length<STARTER_NATIONWIDE_COUNT)return c.json({error:`この県で重ならない標準サイズの候補が${outlines.length}件しか見つかりません。`,retryable:false},409);
    try{await publishStarterAreas(db,c.get('firebaseUser').sub,outlines,{operation:operation_id,prefecture},snapshot);}
    catch(error){
      if(await receipt())return c.json({added:STARTER_NATIONWIDE_COUNT,already_done:true});
      return c.json({error:error instanceof StarterPublishError?error.message:'追加できませんでした。再試行してください。',retryable:true},409);
    }
    return c.json({added:STARTER_NATIONWIDE_COUNT,already_done:false});
  })
  .post('/',zValidator('json',publishStarterTerritoriesSchema),async c=>{
    try{
      await publishStarterAreas(c.env.DB,c.get('firebaseUser').sub,c.req.valid('json').outlines);
      return c.json({territories:await listStarterTerritories(c.env.DB)},201);
    }catch(error){return c.json({error:error instanceof StarterPublishError?error.message:'公開できませんでした。再試行してください。'},error instanceof StarterPublishError?error.status:409);}
  })
  .delete('/:id',async c=>{
    const result=await c.env.DB.prepare(`DELETE FROM starter_territories WHERE id=? AND
      EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin')`).bind(c.req.param('id'),c.get('firebaseUser').sub).run();
    return result.meta.changes?c.json({success:true}):c.json({error:'初期領域が見つかりません。'},404);
  });
