import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {beforeEach,afterEach,describe,it,expect} from 'vitest';
import sharp from 'sharp';
import type {D1Database} from '@cloudflare/workers-types';
import {DISTANCE_EMBLEMS,distanceEmblemAssetId,createStudioUniform,uniformColorRegionsSchema,uniformAssetSchema,recolorUniformPixels,decodeRegionLabels} from '@my-app/shared';
import app from './index';
import {distanceEmblemInventory} from './services/distanceEmblems';
import {distanceRewardInventory} from './services/distanceEmblems';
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

suite('administrator-managed lifetime distance rewards',()=>{
 const api='/admin/distance-rewards';
 const payload={name:'Managed reward',kind:'emblem',required_distance_m:2000,asset:{id:'reward-distance-first-step',revision:1},revision:0};
 const admin=()=>sql("UPDATE users SET role='admin' WHERE id=?",owner);
 it('selects published reward metadata with admin login alone, without exposing drafts, originals or upload access',async()=>{
   const path=api+'/assets?kind=emblem';
   expect((await request(path,null)).status).toBe(401);expect((await request(path)).status).toBe(403);admin();
   let res=await request(path);expect(res.status).toBe(200);expect(res.headers.get('Cache-Control')).toBe('private, no-store');
   const data=await res.json() as any;expect(data.total).toBe(12);expect(data.items.every((a:any)=>a.reward_only&&a.status==='published')).toBe(true);
   expect(JSON.stringify(data)).not.toContain('labels_base64');
   sql("UPDATE uniform_assets SET status='draft' WHERE id='reward-distance-first-step'");
   res=await request(path+'&status=all&search='+encodeURIComponent('はじまりの一歩'));expect((await res.json() as any).items).toEqual([]);
   expect((await request('/admin/uniform-assets?kind=emblem')).status).toBe(403);
   expect((await request('/admin/uniform-assets',owner,'POST',{})).status).toBe(403);
   expect((await request('/admin/uniform-assets/reward-distance-city-strider/source/1')).status).toBe(403);
 });
 async function create(data:Record<string,unknown>={}){
   const response=await request(api,owner,'POST',{...payload,...data});expect(response.status).toBe(201);
   return (await response.json() as any).id as string;
 }
 it('requires authentication and current admin role for every operation, rejects malformed thresholds and content',async()=>{
   for(const method of ['GET','POST','PUT','DELETE']){
     const path=api+(method==='PUT'||method==='DELETE'?'/first-step':'');
     expect((await request(path,null,method,method==='GET'?undefined:payload)).status).toBe(401);
     expect((await request(path,owner,method,method==='GET'?undefined:payload)).status).toBe(403);
   }
   admin();
   for(const change of [{required_distance_m:0},{required_distance_m:11},{required_distance_m:-10},{required_distance_m:100000010},
     {name:''},{kind:'buff'},{kind:'title'},{asset:null},{revision:1},{extra:'unexpected'}])
     expect((await request(api,owner,'POST',{...payload,...change})).status).toBe(400);
   expect((await request(api,owner,'POST',{...payload,asset:{id:'missing',revision:1}})).status).toBe(409);
   expect((await request(api,owner,'POST',{...payload,kind:'pattern'})).status).toBe(409);
   const ordinary=one("SELECT id,revision FROM uniform_assets WHERE kind='emblem' AND reward_only=0 AND status='published' LIMIT 1");
   expect((await request(api,owner,'POST',{...payload,asset:ordinary})).status).toBe(409);
   sql("UPDATE uniform_assets SET status='hidden' WHERE id=?",payload.asset.id);
   expect((await request(api,owner,'POST',payload)).status).toBe(409);
 });
 it('lowers thresholds retroactively, raises them without revoking earned rewards, and does not replace snapshots after content changes',async()=>{
   admin();run(1500);run(1500,'completed',other);const id=await create();
   expect((await distanceRewardInventory(db,owner)).items.find(r=>r.id===id)!.unlocked_at).toBeNull();
   expect((await request(api+'/'+id,owner,'PUT',{...payload,required_distance_m:1000,revision:1})).status).toBe(200);
   const earned=(await distanceRewardInventory(db,owner)).items.find(r=>r.id===id)!;
   expect(earned.unlocked_at).not.toBeNull();
   const updated={...payload,name:'New title',kind:'title',asset:null,required_distance_m:3000,revision:2};
   expect((await request(api+'/'+id,owner,'PUT',updated)).status).toBe(200);
   const retained=(await distanceRewardInventory(db,owner)).items.find(r=>r.id===id)!;
   expect(retained).toMatchObject({name:payload.name,kind:'emblem',asset:payload.asset,revision:2,required_distance_m:1000,changed:true,unlocked_at:earned.unlocked_at});
   let next=(await distanceRewardInventory(db,other)).items.find(r=>r.id===id)!;expect(next).toMatchObject({kind:'title',name:'New title',unlocked_at:null});
   run(1500,'completed',other);next=(await distanceRewardInventory(db,other)).items.find(r=>r.id===id)!;expect(next.unlocked_at).not.toBeNull();
   expect((await request(api+'/'+id,owner,'DELETE',{revision:3})).status).toBe(200);
   expect((await distanceRewardInventory(db,owner)).items.find(r=>r.id===id)).toMatchObject({retired:true,asset:payload.asset});
   await expect(validateUniformReferences(db,{...createStudioUniform(),emblem:payload.asset,part_colors:{emblem:{'part-1':'#AA2244'}}},false,owner)).resolves.toBeUndefined();
   const newcomer='new-reward-fixture';sql('INSERT INTO users(id,login_id,password_hash,name,legacy_running_distance_m) VALUES(?,?,?,?,?)',newcomer,newcomer,'synthetic','Newcomer',100000);
   expect((await distanceRewardInventory(db,newcomer)).items.some(r=>r.id===id)).toBe(false);
 });
 it('keeps snapshots and revisions consistent under competing admin edits and stale deletion, including admin role revocation',async()=>{
   admin();const id=await create();
   const results=await Promise.all(['A','B'].map(name=>request(api+'/'+id,owner,'PUT',{...payload,name,revision:1})));
   expect(results.map(r=>r.status).sort()).toEqual([200,409]);
   expect((await request(api+'/'+id,owner,'DELETE',{revision:1})).status).toBe(409);
   sql("UPDATE users SET role='user' WHERE id=?",owner);
   expect((await request(api+'/'+id,owner,'PUT',{...payload,revision:2})).status).toBe(403);
   admin();expect((await request(api+'/'+id,owner,'DELETE',{revision:2})).status).toBe(200);
   expect((await request(api+'/'+id,owner,'PUT',{...payload,revision:3})).status).toBe(409);
   expect((await request(api+'/'+id,owner,'DELETE',{revision:2})).status).toBe(409);
 });
 it('supports published reward-only patterns and limits live definitions to200 without limiting earned history to six',async()=>{
   admin();const pattern='fixture-distance-pattern',row=one('SELECT * FROM uniform_asset_versions WHERE asset_id=? AND revision=1',payload.asset.id),meta={...JSON.parse(row.metadata_json),id:pattern,kind:'pattern'};
   sql("INSERT INTO uniform_assets(id,kind,name,category,description,status,sort_order,revision,reward_only) VALUES(?,'pattern','Pattern fixture','fixture','','published',0,1,1)",pattern);
   sql('INSERT INTO uniform_asset_versions(asset_id,revision,metadata_json,image_key,thumbnail_key,source_key) VALUES(?,1,?,?,?,?)',pattern,JSON.stringify(meta),row.image_key,row.thumbnail_key,row.source_key);
   const id=await create({kind:'pattern',asset:{id:pattern,revision:1},required_distance_m:10});run(10);
   expect((await distanceRewardInventory(db,owner)).items.find(r=>r.id===id)!.unlocked_at).not.toBeNull();
   await expect(validateUniformReferences(db,{...createStudioUniform(),front_pattern:{id:pattern,revision:1},part_colors:{front_pattern:{'part-1':'#887766'}}},false,owner)).resolves.toBeUndefined();
   native.exec("WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<193) INSERT INTO distance_reward_catalog(id,name,kind,required_distance_m) SELECT 'limit-'||x,'Title '||x,'title',10 FROM n");
   expect((await request(api,owner,'POST',{...payload,kind:'title',asset:null})).status).toBe(409);
   const inventory=await distanceRewardInventory(db,owner);expect(inventory.items).toHaveLength(200);expect(inventory.items.filter(r=>r.unlocked_at)).toHaveLength(194);
   expect((await request(api)).headers.get('Cache-Control')).toBe('private, no-store');
 });
 it('equips earned title snapshots only, retains them after deletion and switches exclusively with chest titles',async()=>{
   admin();const id=await create({kind:'title',asset:null,required_distance_m:10});
   const equip='/map-chests/distance-title';expect((await request(equip,owner,'PUT',{reward_id:id})).status).toBe(403);
   run(10);expect((await request(equip,owner,'PUT',{reward_id:id})).status).toBe(200);
   expect((await request(equip,other,'PUT',{reward_id:id})).status).toBe(403);
   expect((await request(equip,owner,'PUT',{reward_id:'first-step'})).status).toBe(403);
   expect((await request(api+'/'+id,owner,'DELETE',{revision:1})).status).toBe(200);
   expect((await distanceRewardInventory(db,owner)).equipped_title).toBe(id);
   const chest=randomUUID(),session=randomUUID(),title=randomUUID();
   sql("INSERT INTO map_chest_weeks(prefecture_code,expires_at,ready) VALUES('JP-13',9999999999999,1)");
   sql("INSERT INTO map_chests(id,prefecture_code,expires_at,latitude,longitude) VALUES(?,'JP-13',9999999999999,35.68,139.75)",chest);
   sql("INSERT INTO running_sessions(id,user_id,activity_mode,status,distance_m,duration_sec,chest_id) VALUES(?,?,'personal','completed',10,10,?)",session,owner,chest);
   sql("INSERT INTO map_chest_claims(user_id,chest_id,session_id,tier,reward_id,reward_json) VALUES(?,?,?,'small',?,?)",owner,chest,session,title,JSON.stringify({id:title,kind:'title',name:'Chest title',tier:'small',asset:null,buff:null,builtin_code:null,revision:1}));
   expect((await request('/map-chests/title',owner,'PUT',{reward_id:title})).status).toBe(200);
   expect((await distanceRewardInventory(db,owner)).equipped_title).toBeNull();
   expect((await request(equip,owner,'PUT',{reward_id:id})).status).toBe(200);
   expect(one('SELECT COUNT(*) n FROM chest_equipped_titles WHERE user_id=?',owner).n).toBe(0);
   expect((await request(equip,owner,'PUT',{reward_id:null})).status).toBe(200);
   expect((await distanceRewardInventory(db,owner)).equipped_title).toBeNull();
 });
 it('migrates already-owned emblems with their original timestamp and mirrors old Worker grants during deployment',()=>{
   const previous=new SQLite(':memory:');try{
     previous.exec('PRAGMA foreign_keys=ON');const dir=new URL('../migrations/',import.meta.url);
     for(const file of readdirSync(dir).filter(n=>/^\d{4}.*\.sql$/.test(n)&&n<'0076').sort())previous.exec(readFileSync(new URL(file,dir),'utf8'));
     previous.exec("INSERT INTO users(id,login_id,password_hash,name) VALUES('old-owner','old-owner','synthetic','Old'); INSERT INTO distance_emblem_unlocks(user_id,reward_id,asset_id,asset_revision,unlocked_at) VALUES('old-owner','first-step','reward-distance-first-step',1,'2026-12-21 12:00:00')");
     previous.exec(readFileSync(new URL('0076_managed_distance_rewards.sql',dir),'utf8'));
     const old=previous.prepare('SELECT * FROM distance_reward_unlocks').get();expect(old.unlocked_at).toBe('2026-12-21 12:00:00');expect(JSON.parse(old.reward_json)).toMatchObject({name:'はじまりの一歩',asset:payload.asset});
     previous.exec("INSERT INTO distance_emblem_unlocks(user_id,reward_id,asset_id,asset_revision) VALUES('old-owner','city-strider','reward-distance-city-strider',1)");
     expect(previous.prepare('SELECT COUNT(*) n FROM distance_reward_unlocks').get().n).toBe(2);
   }finally{previous.close();}
 });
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
    expect(one('SELECT COUNT(*) n FROM distance_reward_unlocks WHERE user_id=? AND reward_id=?',owner,reward.id).n).toBe(1);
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
    native.exec("CREATE TRIGGER reject_distance_reward BEFORE INSERT ON distance_reward_unlocks BEGIN SELECT RAISE(ABORT,'synthetic reward failure'); END");
    const endpoint='/running/sessions/'+id+'/complete',body={distance_m:1000,duration_sec:600};
    expect((await request(endpoint,owner,'POST',body)).status).toBe(500);
    expect(one('SELECT status FROM running_sessions WHERE id=?',id).status).toBe('active');
    expect(one('SELECT COUNT(*) n FROM distance_reward_unlocks').n).toBe(0);
    native.exec('DROP TRIGGER reject_distance_reward');
    expect((await request(endpoint,owner,'POST',body)).status).toBe(200);
    expect(one('SELECT COUNT(*) n FROM distance_reward_unlocks WHERE user_id=?',owner).n).toBe(1);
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
