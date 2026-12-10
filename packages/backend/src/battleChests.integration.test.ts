import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFileSync,readdirSync } from 'node:fs';
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';
import app from './index';
import { chooseChestPositions } from './services/chestPlacement';
import { chestCandidates } from './data/chestCandidates';
import { metresBetween } from './services/battleSpots';

let Database:typeof import('node:sqlite').DatabaseSync|undefined;
try{Database=createRequire(import.meta.url)('node:sqlite').DatabaseSync;}catch{/* Node22 required. */}
const suite=Database?describe:describe.skip;
const iso=(n:number)=>new Date(n).toISOString();

it('distributes Tokyo draws across occupied cells including Hachioji/Machida, using only bundled public loops',()=>{
  let state=123;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2**32;};
  let hachioji=0,machida=0;
  for(let i=0;i<100;i++){
    const points=chooseChestPositions('JP-13',64,[],random);
    expect(points).toHaveLength(64);
    hachioji+=Number(points.some(p=>p.latitude>35.6&&p.latitude<35.75&&p.longitude>139.2&&p.longitude<139.4));
    machida+=Number(points.some(p=>p.latitude>35.5&&p.latitude<35.65&&p.longitude>139.4&&p.longitude<139.55));
    expect(points.every(p=>chestCandidates['JP-13'].some(([lat,lon])=>p.latitude===lat&&p.longitude===lon))).toBe(true);
    expect(points.every((p,index)=>points.slice(index+1).every(q=>metresBetween(p,q)>=750))).toBe(true);
  }
  expect(hachioji).toBe(100);expect(machida).toBe(100);
  const old=[{latitude:35.68,longitude:139.75}];
  expect(chooseChestPositions('JP-13',1,old,random)).toEqual([]);
  expect(chooseChestPositions('JP-13',10,old,random)).toHaveLength(9);
});

suite('battle chests and opponent discovery on actual SQLite',()=>{
  let sql:import('node:sqlite').DatabaseSync,db:D1Database,now:number;
  const ids={host:randomUUID(),member:randomUUID(),opponent:randomUUID(),outside:randomUUID(),admin:randomUUID(),a:randomUUID(),b:randomUUID(),c:randomUUID()};
  const run=(query:string,...args:any[])=>sql.prepare(query).run(...args);
  const one=(query:string,...args:any[])=>sql.prepare(query).get(...args) as any;
  const rows=(query:string,...args:any[])=>sql.prepare(query).all(...args) as any[];
  const stmt=(query:string,args:any[]=[]):any=>({bind:(...v:any[])=>{if(v.length>100)throw new Error('D1 parameter limit');return stmt(query,v);},
    first:async()=>one(query,...args)??null,all:async()=>({results:rows(query,...args)}),
    run:async()=>({meta:{changes:Number(run(query,...args).changes)}})});
  const request=(path:string,method='GET',body?:unknown,user=ids.host)=>app.request('/api'+path,{method,
    headers:{'Content-Type':'application/json',Authorization:'Bearer test-token:'+user},body:body===undefined?undefined:JSON.stringify(body)},
    {DB:db,AUTH_TEST_MODE:'isolated-fixture'} as any);
  const buff=(name='追い風')=>({name,kind:'buff',tier:'medium',asset:null,builtin_code:null,buff:{boost_percent:12,duration_minutes:7},revision:0});
  const invitation=(extra={})=>({opponent_team_ids:[ids.b],starts_at:iso(now+3600000),ends_at:iso(now+7200000),map_mode:'isolated',spots_enabled:false,
    chests_enabled:true,chest_buff_ids:[],map_latitude:35.68,map_longitude:139.75,location_recorded_at:iso(now),...extra});
  async function makeBattle(buffIds:string[]=[]){
    const response=await request('/teams/battles','POST',invitation({chest_buff_ids:buffIds}));
    expect(response.status).toBe(200);return (await response.json() as any).battle_id as string;
  }
  function activate(id:string){
    run("UPDATE team_battles SET status='accepted',starts_at=?,ends_at=? WHERE id=?",iso(now-3600000),iso(now+3600000),id);
    run("UPDATE team_battle_participants SET invitation_status='accepted' WHERE battle_id=?",id);
    for(const [user,team] of [[ids.host,ids.a],[ids.member,ids.a],[ids.opponent,ids.b]])run('INSERT OR REPLACE INTO team_battle_members(battle_id,user_id,team_id,admitted_at) VALUES(?,?,?,?)',id,user,team,iso(now-3600000));
  }
  async function complete(id:string,user=ids.host,chest?:string,open=false){
    const target=chest?one('SELECT * FROM map_chests WHERE id=?',chest):one('SELECT * FROM map_chests WHERE battle_id=? LIMIT 1',id);
    const start=await request('/running/sessions','POST',{activity_mode:'team',battle_id:id,chest_id:target.id},user);
    expect(start.status).toBe(201);const session=(await start.json() as any).session_id;
    for(let index=0;index<(open?12:25);index++){
      const angle=(index===24?0:index)*Math.PI/12;
      run('INSERT INTO running_chest_points(session_id,sequence,latitude,longitude,captured_at) VALUES(?,?,?,?,?)',session,index,target.latitude+Math.sin(angle)*85/111195,target.longitude+Math.cos(angle)*85/(111195*Math.cos(target.latitude*Math.PI/180)),now-240000+index*10000);
    }
    const result=await request(`/running/sessions/${session}/complete`,'POST',{distance_m:650,duration_sec:240},user);
    expect(result.status).toBe(200);return {data:await result.json() as any,session,chest:target.id};
  }
  beforeEach(()=>{
    sql=new Database!(':memory:');const dir=new URL('../migrations/',import.meta.url);
    for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(f,dir),'utf8'));
    db={prepare:stmt,batch:async(statements:any[])=>{sql.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}}} as any;
    now=Date.now();vi.spyOn(Date,'now').mockImplementation(()=>now);
    for(const user of [ids.host,ids.member,ids.opponent,ids.outside,ids.admin])run('INSERT INTO users(id,login_id,password_hash,name,role) VALUES(?,?,?,?,?)',user,user,'synthetic',user,user===ids.admin?'admin':'user');
    for(const [team,owner,name] of [[ids.a,ids.host,'東京ラン'],[ids.b,ids.opponent,'八王子ラン'],[ids.c,ids.outside,'町田ラン']]){
      run('INSERT INTO teams(id,owner_id,name) VALUES(?,?,?)',team,owner,name);run('UPDATE users SET team_id=? WHERE id=?',team,owner);
    }
    run('UPDATE users SET team_id=? WHERE id=?',ids.a,ids.member);
  });
  afterEach(()=>{vi.restoreAllMocks();sql.close();});

  it('restricts counts to administrators and detects stale edits and invalid limits',async()=>{
    const settings={personal_count:40,battle_count:30,revision:1};
    expect((await request('/admin/chest-placement')).status).toBe(403);
    expect((await request('/admin/chest-placement','PUT',settings)).status).toBe(403);
    expect((await request('/admin/chest-placement','PUT',{...settings,battle_count:129},ids.admin)).status).toBe(400);
    const saved=await request('/admin/chest-placement','PUT',settings,ids.admin);
    expect(await saved.json()).toEqual({...settings,revision:2});
    expect((await request('/admin/chest-placement','PUT',settings,ids.admin)).status).toBe(409);
    expect((await request('/admin/chest-rewards','POST',buff(),ids.host)).status).toBe(403);
  });

  it('supports 128 chests and 50 opponents within D1 bind bounds and preserves existing weekly IDs on count changes',async()=>{
    await request('/admin/chest-placement','PUT',{personal_count:128,battle_count:128,revision:1},ids.admin);
    const opponents=[ids.b];
    for(let i=1;i<50;i++){const id=randomUUID();run('INSERT INTO teams(id,owner_id,name) VALUES(?,?,?)',id,ids.outside,'Large fixture '+i);opponents.push(id);}
    const response=await request('/teams/battles','POST',invitation({opponent_team_ids:opponents}));
    expect(response.status).toBe(200);const id=(await response.json() as any).battle_id;
    expect(rows('SELECT * FROM map_chests WHERE battle_id=?',id)).toHaveLength(128);
    expect(rows('SELECT * FROM team_battle_participants WHERE battle_id=?',id)).toHaveLength(51);
    const first=await request('/map-chests/nearby','POST',{latitude:35.68,longitude:139.75});
    expect(first.status).toBe(200);const catalog=await first.json() as any;expect(catalog.chests).toHaveLength(128);
    await request('/admin/chest-placement','PUT',{personal_count:1,battle_count:1,revision:2},ids.admin);
    const second=await request('/map-chests/nearby','POST',{latitude:35.68,longitude:139.75});
    expect(await second.json()).toEqual(catalog);
    const battleMap=await request(`/battle-maps/${id}/chests`);expect((await battleMap.json() as any).chests).toHaveLength(128);
  });

  it('snapshots only admin-defined buffs/counts and host-selected options without exposing the leader GPS',async()=>{
    const reward=await request('/admin/chest-rewards','POST',buff(),ids.admin),buffId=(await reward.json() as any).id;
    expect((await request('/teams/battles','POST',invitation(),ids.member)).status).toBe(403);
    expect((await request('/teams/battles','POST',invitation({expected_prefecture_code:'JP-14'}))).status).toBe(400);
    expect((await request('/teams/battles','POST',invitation({chest_buff_ids:[randomUUID()]}))).status).toBe(409);
    const id=await makeBattle([buffId]),snapshot=JSON.parse(one('SELECT chest_rules_json FROM team_battles WHERE id=?',id).chest_rules_json);
    expect(snapshot).toMatchObject({count:48,buffs:[{id:buffId,buff:{boost_percent:12,duration_minutes:7}}]});
    expect(rows('SELECT * FROM map_chests WHERE battle_id=?',id)).toHaveLength(48);
    expect(one('SELECT map_latitude,map_longitude,prefecture_code FROM team_battles WHERE id=?',id)).toMatchObject({map_latitude:null,map_longitude:null,prefecture_code:'JP-13'});
    await request('/admin/chest-rewards/'+buffId,'DELETE',{revision:1},ids.admin);
    await request('/admin/chest-placement','PUT',{personal_count:40,battle_count:10,revision:1},ids.admin);
    const summary=(await (await request('/battle-maps/'+id)).json() as any).battle;
    expect(summary.chest_rules).toEqual(snapshot);
    expect((await request(`/battle-maps/${id}/chests`,'GET',undefined,ids.outside)).status).toBe(404);
    const chests=(await (await request(`/battle-maps/${id}/chests`)).json() as any).chests;
    expect(chests).toHaveLength(48);
    expect((await request('/running/sessions','POST',{activity_mode:'personal',chest_id:chests[0].id})).status).toBe(409);
    expect((await request('/teams/battles','POST',invitation({chests_enabled:false,chest_buff_ids:[buffId]}))).status).toBe(400);
  });

  it('awards cosmetic and snapshotted buff after a closed trace once per team/chest, and survives retries',async()=>{
    const reward=await request('/admin/chest-rewards','POST',buff(),ids.admin),buffId=(await reward.json() as any).id;
    const id=await makeBattle([buffId]);activate(id);
    await request('/admin/chest-rewards/'+buffId,'DELETE',{revision:1},ids.admin);
    const first=await complete(id);
    expect(first.data.chest).toMatchObject({tier:'medium',battle_buff:{id:buffId,buff:{boost_percent:12,duration_minutes:7}}});
    const stored=one('SELECT * FROM battle_chest_buffs WHERE battle_id=?',id);
    expect(Date.parse(stored.ends_at)-Date.parse(stored.starts_at)).toBe(7*60000);
    const retry=await request(`/running/sessions/${first.session}/complete`,'POST',{distance_m:650,duration_sec:240});
    expect((await retry.json() as any).chest).toEqual(first.data.chest);
    const teammate=await complete(id,ids.member,first.chest);
    expect(teammate.data.chest.reward_id).toBeTruthy();expect(teammate.data.chest.battle_buff).toBeUndefined();
    const opponent=await complete(id,ids.opponent,first.chest);
    expect(opponent.data.chest.battle_buff.id).toBe(buffId);
    expect(rows('SELECT * FROM battle_chest_buffs WHERE battle_id=?',id)).toHaveLength(2);
  });

  it('rejects cross-battle chests, open traces, expired and disabled-buff awards',async()=>{
    const id=await makeBattle(),other=await makeBattle();activate(id);activate(other);
    const foreign=one('SELECT id FROM map_chests WHERE battle_id=? LIMIT 1',other).id;
    expect((await request('/running/sessions','POST',{activity_mode:'team',battle_id:id,chest_id:foreign})).status).toBe(409);
    const open=await complete(id,ids.host,undefined,true);expect(open.data.chest).toBeNull();
    const closed=await complete(id,ids.member);expect(closed.data.chest.reward_id).toBeTruthy();expect(closed.data.chest.battle_buff).toBeUndefined();
    expect(rows('SELECT * FROM battle_chest_buffs')).toHaveLength(0);
    run('UPDATE team_battles SET ends_at=? WHERE id=?',iso(now-1000),id);
    expect((await request('/running/sessions','POST',{activity_mode:'team',battle_id:id})).status).toBe(409);
  });

  it('searches literal team names, pages results, and requires mutual friendship without leaking friend identity',async()=>{
    run('INSERT INTO friends(user_id,friend_id) VALUES(?,?)',ids.host,ids.opponent);
    let data=await (await request('/teams/opponents?friends_only=true')).json() as any;expect(data.teams).toEqual([]);
    run('INSERT INTO friends(user_id,friend_id) VALUES(?,?)',ids.opponent,ids.host);
    data=await (await request('/teams/opponents?friends_only=true')).json() as any;
    expect(data.teams).toEqual([{id:ids.b,name:'八王子ラン',has_friend:true}]);
    const search=await (await request('/teams/opponents?q='+encodeURIComponent('町田'))).json() as any;
    expect(search.teams).toEqual([{id:ids.c,name:'町田ラン',has_friend:false}]);
    expect((await (await request('/teams/opponents?q=%25')).json() as any).teams).toEqual([]);
    for(let i=0;i<36;i++)run('INSERT INTO teams(id,owner_id,name) VALUES(?,?,?)',randomUUID(),ids.outside,'Paging '+String(i).padStart(2,'0'));
    const page=await (await request('/teams/opponents?q=Paging')).json() as any;
    expect(page.teams).toHaveLength(30);expect(page.has_more).toBe(true);
    const next=await (await request('/teams/opponents?q=Paging&offset=30')).json() as any;
    expect(next.teams).toHaveLength(6);expect(next.has_more).toBe(false);
    expect((await request('/teams/opponents?offset=-1')).status).toBe(400);
    expect(JSON.stringify(data)).not.toContain(ids.opponent);
  });
});
