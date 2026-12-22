import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {beforeEach,afterEach,describe,it,expect} from 'vitest';
import sharp from 'sharp';
import type {D1Database} from '@cloudflare/workers-types';
import {DISTANCE_EMBLEMS,distanceEmblemAssetId,createStudioUniform,uniformColorRegionsSchema,uniformAssetSchema,recolorUniformPixels,decodeRegionLabels} from '@my-app/shared';
import app from './index';
import {distanceEmblemInventory} from './services/distanceEmblems';
import {validateUniformReferences} from './services/uniformAssetStorage';
import {claimChest,acquiredChestReward} from './services/mapChests';
let SQLite:any;try{SQLite=createRequire(import.meta.url)('node:sqlite').DatabaseSync;}catch{}
const suite=SQLite?describe:describe.skip;
let native:any,db:D1Database;
const owner='reward-fixture-owner',other='reward-fixture-other';
const one=(query:string,...args:unknown[])=>native.prepare(query).get(...args);
const all=(query:string,...args:unknown[])=>native.prepare(query).all(...args);
const sql=(query:string,...args:unknown[])=>native.prepare(query).run(...args);
const stmt=(query:string,args:unknown[]=[]):any=>({bind:(...v:unknown[])=>stmt(query,v),first:async()=>one(query,...args)??null,
  all:async()=>({results:all(query,...args)}),run:async()=>({meta:{changes:Number(sql(query,...args).changes)}})});
const request=(path:string,user:string|null=owner,method='GET',body?:unknown)=>app.request('/api'+path,{
  method,headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer test-token:'+user}:{})},body:body===undefined?undefined:JSON.stringify(body),
},{DB:db,AUTH_TEST_MODE:'isolated-fixture'} as any);
function run(distance:number,status='completed',user=owner){sql("INSERT INTO running_sessions(id,user_id,activity_mode,status,distance_m,duration_sec) VALUES(?,?,'personal',?,?,600)",randomUUID(),user,status,distance);}
beforeEach(()=>{
  if(!SQLite)return;native=new SQLite(':memory:');native.exec('PRAGMA foreign_keys=ON');
  const dir=new URL('../migrations/',import.meta.url);for(const f of readdirSync(dir).filter(n=>/^\d{4}.*\.sql$/.test(n)).sort())native.exec(readFileSync(new URL(f,dir),'utf8'));
  for(const u of [owner,other])sql('INSERT INTO users(id,login_id,password_hash,name) VALUES(?,?,?,?)',u,u,'synthetic','Reward fixture');
  let queue:Promise<unknown>=Promise.resolve();db={prepare:stmt,batch:(statements:any[])=>{const job=queue.then(async()=>{native.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());native.exec('COMMIT');return r;}catch(e){native.exec('ROLLBACK');throw e;}});queue=job.catch(()=>{});return job;}} as unknown as D1Database;
});
afterEach(()=>native?.close());
suite('twelve earned, independently recolorable emblems on actual SQL',()=>{
  it('ships twelve distinct immutable PNGs and valid authored semantic masks; recolors one part without changing the others or alpha',async()=>{
    const rows=all("SELECT v.* FROM uniform_asset_versions v JOIN uniform_assets a ON a.id=v.asset_id WHERE a.id LIKE 'reward-%'");expect(rows).toHaveLength(12);
    const pngs=new Set<string>();
    for(const row of rows){
      const asset=uniformAssetSchema.parse(JSON.parse(row.metadata_json));expect(asset.reward_only).toBe(true);expect(asset.color_regions!.parts.length).toBeGreaterThanOrEqual(5);
      const regions=uniformColorRegionsSchema.parse(JSON.parse(one('SELECT source_json FROM uniform_field_sources WHERE source_key=?',row.source_key).source_json).color_regions);
      const image=one('SELECT png_base64 FROM uniform_field_images WHERE image_key=?',row.image_key).png_base64;pngs.add(image);
      const {data,info}=await sharp(Buffer.from(image,'base64')).ensureAlpha().raw().toBuffer({resolveWithObject:true});expect([info.width,info.height]).toEqual([192,192]);
      const labels=decodeRegionLabels(regions),changed=recolorUniformPixels(new Uint8ClampedArray(data),192,192,regions,{'part-1':'#F0138E'});
      let painted=0,correct=true;
      for(let p=0;p<labels.length;p++){
        const k=p*4;correct&&=changed[k+3]===data[k+3];
        if(labels[p]===1&&data[k+3]){correct&&=changed[k]===240&&changed[k+1]===19&&changed[k+2]===142;painted++;}
        else correct&&=[0,1,2,3].every(j=>changed[k+j]===data[k+j]);
      }
      expect(painted).toBeGreaterThan(100);
      expect(correct).toBe(true);
    }
    expect(pngs.size).toBe(12);
  });
  it.each(DISTANCE_EMBLEMS)('unlocks exactly at $required_distance_m meters, once, and grants existing qualified users',async reward=>{
    run(reward.required_distance_m-1);let inv=await distanceEmblemInventory(db,owner);
    expect(inv.items.find(r=>r.id===reward.id)!.unlocked_at).toBeNull();
    run(1);inv=await distanceEmblemInventory(db,owner);const earned=inv.items.find(r=>r.id===reward.id)!;expect(earned.unlocked_at).not.toBeNull();
    const copies=await Promise.all([distanceEmblemInventory(db,owner),distanceEmblemInventory(db,owner)]);
    expect(copies.every(v=>v.items.find(r=>r.id===reward.id)!.unlocked_at===earned.unlocked_at)).toBe(true);
    expect(one('SELECT COUNT(*) n FROM distance_emblem_unlocks WHERE user_id=? AND reward_id=?',owner,reward.id).n).toBe(1);
    expect((await distanceEmblemInventory(db,other)).items.every(r=>r.unlocked_at===null)).toBe(true);
  });
  it('excludes active/abandoned and external records, preserves the same legacy total as distance titles, exposes only the requester',async()=>{
    run(2000,'active');run(2000,'abandoned');
    sql('INSERT INTO external_running_links(user_id,enabled,operation_id) VALUES(?,1,?)',owner,randomUUID());
    sql('INSERT INTO external_running_records(user_id,source_id,record_id,started_at_ms,ended_at_ms,distance_m) VALUES(?,?,?,?,?,?)',owner,'com.fitnesskeeper.runkeeper',randomUUID(),1,3600000,300000);
    let result=await request('/map-chests/distance-emblems');expect(result.status).toBe(200);expect(await result.json()).toMatchObject({total_distance_m:0});
    expect((await request('/map-chests/distance-emblems',null)).status).toBe(401);
    sql('UPDATE users SET legacy_running_distance_m=1000 WHERE id=?',owner);
    result=await request('/map-chests/distance-emblems');expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    const data=await result.json() as any;expect(data.total_distance_m).toBe(1000);expect(data.items.filter((r:any)=>r.unlocked_at)).toHaveLength(1);
    expect((await (await request('/map-chests/distance-emblems',other)).json() as any).total_distance_m).toBe(0);
  });
  it('denies guessed IDs, unearned high milestones, wrong revisions, unknown parts and team use; saves owned colors with optimistic revision',async()=>{
    const ref={id:distanceEmblemAssetId('first-step'),revision:1};
    const design={...createStudioUniform(),emblem:ref,part_colors:{emblem:{'part-1':'#22AA99','part-5':'#111122'}}};
    await expect(validateUniformReferences(db,design,false,owner)).rejects.toThrow('獲得済み');
    run(1000);
    expect((await request('/uniforms/personal',owner,'PUT',{design,revision:0})).status).toBe(200);
    expect(JSON.parse(one('SELECT design_json FROM user_uniforms WHERE user_id=?',owner).design_json).part_colors).toEqual(design.part_colors);
    expect((await request('/uniforms/personal',owner,'PUT',{design,revision:0})).status).toBe(409);
    await expect(validateUniformReferences(db,design,false,other)).rejects.toThrow('獲得済み');
    await expect(validateUniformReferences(db,design)).rejects.toThrow('獲得済み');
    await expect(validateUniformReferences(db,{...design,emblem:{...ref,revision:2}},false,owner)).rejects.toThrow('バージョン');
    await expect(validateUniformReferences(db,{...design,emblem:{id:distanceEmblemAssetId('world-wings'),revision:1}},false,owner)).rejects.toThrow('獲得済み');
    await expect(validateUniformReferences(db,{...design,part_colors:{emblem:{'part-16':'#FFFFFF'}}},false,owner)).rejects.toThrow('部位カラー');
  });
  it('rolls back run completion if storing the earned distance reward fails, then grants it on a safe retry',async()=>{
    const started=await request('/running/sessions',owner,'POST',{activity_mode:'personal'});expect(started.status).toBe(201);
    const id=(await started.json() as any).session_id;
    native.exec("CREATE TRIGGER reject_distance_reward BEFORE INSERT ON distance_emblem_unlocks BEGIN SELECT RAISE(ABORT,'synthetic reward failure'); END");
    const endpoint='/running/sessions/'+id+'/complete',body={distance_m:1000,duration_sec:600};
    expect((await request(endpoint,owner,'POST',body)).status).toBe(500);
    expect(one('SELECT status FROM running_sessions WHERE id=?',id).status).toBe('active');
    expect(one('SELECT COUNT(*) n FROM distance_emblem_unlocks').n).toBe(0);
    native.exec('DROP TRIGGER reject_distance_reward');
    expect((await request(endpoint,owner,'POST',body)).status).toBe(200);
    expect(one('SELECT COUNT(*) n FROM distance_emblem_unlocks WHERE user_id=?',owner).n).toBe(1);
  });
  it('seeds two chest emblems per tier, draws every reward without duplicates, and preserves earned revisions after catalogue archival',async()=>{
    expect(all("SELECT tier,COUNT(*) n FROM chest_reward_catalog WHERE asset_id LIKE 'reward-chest-%' GROUP BY tier")).toEqual(expect.arrayContaining([{tier:'small',n:2},{tier:'medium',n:2},{tier:'large',n:2}]));
    for(const tier of ['small','medium','large'] as const){
      const ids=all("SELECT id FROM chest_reward_catalog WHERE tier=? AND archived=0 AND kind<>'buff'",tier).map((r:any)=>r.id);const drawn=[];
      for(let i=0;i<=ids.length;i++){
        const chest=randomUUID(),session=randomUUID(),expiry=Date.now()+86400000;
        sql('INSERT OR IGNORE INTO map_chest_weeks(prefecture_code,expires_at,ready) VALUES(?,?,1)','JP-13',expiry);
        sql('INSERT INTO map_chests(id,prefecture_code,expires_at,latitude,longitude) VALUES(?,?,?,?,?)',chest,'JP-13',expiry,35.68,139.75);
        sql("INSERT INTO running_sessions(id,user_id,activity_mode,status,distance_m,duration_sec,chest_id,completed_at) VALUES(?,?,'personal','completed',1000,600,?,CURRENT_TIMESTAMP)",session,owner,chest);
        await claimChest(db,session,owner,tier).run();const row=one('SELECT reward_id,reward_json FROM map_chest_claims WHERE session_id=?',session);
        if(i<ids.length){drawn.push(row.reward_id);const reward=acquiredChestReward(row)!;
          if(reward.asset){await validateUniformReferences(db,{...createStudioUniform(),emblem:reward.asset},false,owner);
            await expect(validateUniformReferences(db,{...createStudioUniform(),emblem:reward.asset},false,other)).rejects.toThrow('獲得済み');}
        }else expect(row.reward_id).toBeNull();
      }
      expect(drawn.sort()).toEqual(ids.sort());
    }
    sql("UPDATE chest_reward_catalog SET archived=1 WHERE asset_id LIKE 'reward-chest-%'");
    const owned=JSON.parse(one("SELECT reward_json FROM map_chest_claims WHERE json_extract(reward_json,'$.asset.id') LIKE 'reward-chest-%' LIMIT 1").reward_json);
    await expect(validateUniformReferences(db,{...createStudioUniform(),emblem:owned.asset},false,owner)).resolves.toBeUndefined();
  });
  it('serves seeded part maps without R2/KV and hides reward-only assets from the ordinary catalogue; migration is idempotent',async()=>{
    for(const row of all("SELECT id FROM uniform_assets WHERE id LIKE 'reward-%'")){
      const map=await request(`/uniform-assets/${row.id}/versions/1/regions`);expect(map.status).toBe(200);expect(map.headers.get('Cache-Control')).toBe('private, no-store');
      expect(uniformColorRegionsSchema.safeParse((await map.json() as any).regions).success).toBe(true);
      expect((await request(`/uniform-assets/${row.id}/versions/1/regions`,null)).status).toBe(401);
      const png=await request(`/uniform-assets/${row.id}/versions/1/image/full`,null);expect(png.status).toBe(200);expect(png.headers.get('Content-Type')).toBe('image/png');
    }
    const normal=await request('/uniform-assets?kind=emblem&search=はじまりの一歩');expect((await normal.json() as any).total).toBe(0);
    native.exec(readFileSync(new URL('../migrations/0075_reward_emblems.sql',import.meta.url),'utf8'));
    expect(one("SELECT COUNT(*) n FROM uniform_assets WHERE id LIKE 'reward-%'").n).toBe(12);
  });
});
