import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {afterEach,beforeEach,describe,it,expect} from 'vitest';
import {createDefaultUniform,createStudioUniform,rankingResponseSchema} from '@my-app/shared';
import type {D1Database} from '@cloudflare/workers-types';
import app from './index';
import {issueSession} from './services/authSession';
let SQLite:any;try{SQLite=createRequire(import.meta.url)('node:sqlite').DatabaseSync;}catch{}
const suite=SQLite?describe:describe.skip;
let native:any,queries:string[],token:string;
const run=(sql:string,...args:any[])=>native.prepare(sql).run(...args);
const statement=(sql:string,args:any[]=[]):any=>({bind:(...values:any[])=>statement(sql,values),first:async()=>native.prepare(sql).get(...args)??null,all:async()=>({success:true,results:native.prepare(sql).all(...args)}),run:async()=>({success:true,meta:{changes:Number(run(sql,...args).changes)}})});
const db={prepare:(sql:string)=>{queries.push(sql);return statement(sql);},batch:async(items:any[])=>{native.exec('BEGIN');try{const result=[];for(const item of items)result.push(await item.run());native.exec('COMMIT');return result;}catch(e){native.exec('ROLLBACK');throw e;}}} as unknown as D1Database;
async function ranking(query=''){
  const response=await app.request('/api/ranking'+query,{headers:{Authorization:'Bearer '+token}},{DB:db} as any);
  expect(response.status).toBe(200);return rankingResponseSchema.parse(await response.json()).ranking;
}
beforeEach(async()=>{
  if(!SQLite)return;native=new SQLite(':memory:');queries=[];
  const dir=new URL('../migrations/',import.meta.url);for(const file of readdirSync(dir).filter(f=>/^\d{4}.*\.sql$/.test(f)).sort())native.exec(readFileSync(new URL(file,dir),'utf8'));
  for(const [id,name] of [['a','Runner Alpha'],['b','Runner Beta']])run('INSERT INTO users(id,login_id,password_hash,name) VALUES(?,?,?,?)',id,id,'fixture',name);
  run("INSERT INTO teams(id,name,owner_id) VALUES('club','Club One','a')");run("UPDATE users SET team_id='club'");
  token=await issueSession(db,'a');queries=[];
});
afterEach(()=>native?.close());
suite('equipped ranking outfits against actual SQLite',()=>{
  it('shows saved personal design on all individual lookup paths without editing it',async()=>{
    const design={...createDefaultUniform(),jersey_name:'ALPHA',number:'17'};
    run('INSERT INTO user_uniforms(user_id,design_json) VALUES(?,?)','a',JSON.stringify(design));
    for(const query of ['', '?player_name=Alpha','?player_id=a','?team_name=Club','?friends_only=true']){
      const rows=await ranking(query);expect(rows.find(r=>r.name==='Runner Alpha')?.uniform).toEqual(design);
      expect(rows.every(r=>!('uniform_id' in r))).toBe(true);
    }
    expect(native.prepare("SELECT revision FROM user_uniforms WHERE user_id='a'").get().revision).toBe(1);
  });
  it('uses common team design without leaking member lettering or personal outfit',async()=>{
    const personal={...createDefaultUniform(),jersey_name:'PERSONAL'};
    const team={...createDefaultUniform(true),jersey_name:'CLUB'};
    run('INSERT INTO user_uniforms(user_id,design_json) VALUES(?,?)','a',JSON.stringify(personal));
    run('INSERT INTO team_uniforms(team_id,design_json) VALUES(?,?)','club',JSON.stringify(team));
    run('INSERT INTO team_uniform_personalizations(team_id,user_id,personalization_json) VALUES(?,?,?)','club','a',JSON.stringify({jersey_name:'PRIVATE',number:'99'}));
    const rows=await ranking('?type=team&team_name=Club');expect(rows[0].uniform).toEqual(team);expect(JSON.stringify(rows)).not.toContain('PRIVATE');
  });
  it('keeps names, points, order and filters and batches only the returned page',async()=>{
    const rows=await ranking();expect(rows.map(r=>r.name).sort()).toContain('Runner Alpha');expect(rows.every(r=>r.points===0&&r.territories===0)).toBe(true);
    expect(queries.filter(q=>q.includes('FROM user_uniforms'))).toHaveLength(1);
    queries=[];expect(await ranking('?player_name=DoesNotExist')).toEqual([]);expect(queries.some(q=>q.includes('FROM user_uniforms'))).toBe(false);
    const filtered=await ranking('?friends_only=true');expect(filtered.map(r=>r.name)).toEqual(['Runner Alpha']);
  });
  it('keeps nonzero area ordering and period filters while adding outfits',async()=>{
    run("INSERT INTO territories(id,user_id,latitude,longitude,area_sqm,time_period,team_id) VALUES('ta','a',35,139,1000,'morning','club')");
    run("INSERT INTO territories(id,user_id,latitude,longitude,area_sqm,time_period,team_id) VALUES('tb','b',35,139,2000,'night','club')");
    const rows=await ranking();expect(rows.slice(0,2).map(r=>[r.name,r.points,r.territories])).toEqual([['Runner Beta',2000,1],['Runner Alpha',1000,1]]);
    expect((await ranking('?period=morning&duration=daily'))[0].name).toBe('Runner Alpha');
    expect((await ranking('?type=team'))[0].points).toBe(3000);
  });
  it('supplies a standard design for unset/corrupt records and supports studio builtins',async()=>{
    run("INSERT INTO user_uniforms(user_id,design_json) VALUES('a','broken json')");
    let rows=await ranking();expect(rows.find(r=>r.name==='Runner Alpha')?.uniform?.version).toBe(1);expect(rows.find(r=>r.name==='Runner Beta')?.uniform?.version).toBe(1);
    const design=createStudioUniform();run('UPDATE user_uniforms SET design_json=? WHERE user_id=?',JSON.stringify(design),'a');
    rows=await ranking('?player_id=a');expect(rows[0].uniform).toEqual(design);
  });
  it.each(['draft','hidden','published'])('exposes custom assets only when the referenced version is published (%s)',async status=>{
    const design={...createStudioUniform(),emblem:{id:'custom-emblem',revision:1}};
    run('INSERT INTO user_uniforms(user_id,design_json) VALUES(?,?)','a',JSON.stringify(design));
    run('INSERT INTO uniform_assets(id,kind,name,category,status,revision) VALUES(?,?,?,?,?,?)','custom-emblem','emblem','Emblem','test',status,1);
    run('INSERT INTO uniform_asset_versions(asset_id,revision,metadata_json) VALUES(?,?,?)','custom-emblem',1,'{}');
    const rows=await ranking('?player_id=a');expect(rows[0].uniform?.version).toBe(status==='published'?2:1);
    if(status!=='published')expect(JSON.stringify(rows)).not.toContain('custom-emblem');
    if(status==='published'){
      design.emblem.revision=2;run('UPDATE user_uniforms SET design_json=? WHERE user_id=?',JSON.stringify(design),'a');
      expect((await ranking('?player_id=a'))[0].uniform?.version).toBe(1);
    }
  });
});
