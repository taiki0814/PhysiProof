import {createRequire} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import type {D1Database} from '@cloudflare/workers-types';
import {EXTERNAL_RUNNING_WINDOW_MS,externalRunningDisplay,getRunningTitleProgress,externalRouteMeters,externalRoutePublicViewSchema,externalRouteDistance,routeProposalSchema} from '@my-app/shared';
import {claimRouteBudget,generateRouteProposal} from './services/routeProposals';
import app from './index';
import {issueSession} from './services/authSession';
import {purgeExternalRunning} from './services/externalRunningRetention';
import {contributionHash,purgeRouteContributions} from './routes/routeContributions';
let SQLite:any;try{SQLite=createRequire(import.meta.url)('node:sqlite').DatabaseSync;}catch{}
const suite=SQLite?describe:describe.skip,owner=randomUUID(),other=randomUUID();
let native:any,tokens:Record<string,string>,queue:Promise<unknown>,now:number;
const sql=(q:string,...args:unknown[])=>native.prepare(q).run(...args);
const one=(q:string,...args:unknown[])=>native.prepare(q).get(...args);
const all=(q:string,...args:unknown[])=>native.prepare(q).all(...args);
const statement=(q:string,args:unknown[]=[]):any=>({bind:(...a:unknown[])=>statement(q,a),first:async()=>one(q,...args)??null,all:async()=>({success:true,results:all(q,...args)}),run:async()=>({success:true,meta:{changes:Number(sql(q,...args).changes)}})});
const db={prepare:statement,batch:(items:any[])=>{const work=queue.then(async()=>{native.exec('BEGIN');try{const r=[];for(const s of items)r.push(await s.run());native.exec('COMMIT');return r;}catch(e){native.exec('ROLLBACK');throw e;}});queue=work.catch(()=>{});return work;}} as unknown as D1Database;
const req=(path='',method='GET',body?:unknown,user:string|null=owner)=>app.request('/api/running/external'+path,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+tokens[user]}:{})},body:body===undefined?undefined:JSON.stringify(body)},{DB:db} as any);
const view=async(user=owner)=>await(await req('','GET',undefined,user)).json() as any;
const record=(p={})=>({record_id:randomUUID(),source_id:'watch.app',started_at_ms:now-3600000,ended_at_ms:now-1800000,distance_m:5000,...p});
const snapshot=(revision:number,records=[record()])=>({provider:'health_connect',revision,window_start_ms:now-EXTERNAL_RUNNING_WINDOW_MS,window_end_ms:now,records});
const enable=async(user=owner)=>{const v=await view(user),r=await req('/consent','PUT',{enabled:true,revision:v.revision},user);expect(r.status).toBe(200);return (await r.json() as any).revision as number;};
const routePayload=(revision:number,p={})=>({revision,storage_consent:true,route_id:'a'.repeat(64),source_id:'file.runkeeper',started_at_ms:now-7200000,ended_at_ms:now-3600000,segments:[Array.from({length:41},(_,i)=>[35,139+i*.001])],...p});
const routes=async(user=owner)=>await(await req('/routes','GET',undefined,user)).json() as any;
const community=async(user:string|null=other)=>{const r=await req('/routes/community?south=34.9&north=35.1&west=138.9&east=139.2','GET',undefined,user);return {response:r,data:await r.json() as any};};
const contribution=(path='',body?:unknown,ip='192.0.2.1')=>app.request('/api/route-contributions'+path,{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':ip},body:JSON.stringify(body)},{DB:db} as any);
const review=(path='',method='GET',body?:unknown,user:string|null=owner)=>app.request('/api/admin/route-contributions'+path,{method,headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+tokens[user]}:{})},body:body===undefined?undefined:JSON.stringify(body)},{DB:db} as any);
const donorKey='d'.repeat(64);
const donorPayload=async(offset=0)=>({id:randomUUID(),deletion_hash:await contributionHash(donorKey),source_id:'file.runkeeper',started_at_ms:now-7200000,ended_at_ms:now-3600000,segments:[Array.from({length:41},(_,i)=>[35+offset*.001,139+i*.001])],ownership_confirm:true,storage_consent:true,public_consent:true,consent_version:1});
beforeEach(async()=>{
  if(!SQLite)return;native=new SQLite(':memory:');native.exec('PRAGMA foreign_keys=ON');queue=Promise.resolve();
  const dir=new URL('../migrations/',import.meta.url);for(const f of readdirSync(dir).filter(f=>/^\d{4}.*\.sql$/.test(f)).sort())native.exec(readFileSync(new URL(f,dir),'utf8'));
  for(const id of [owner,other])sql('INSERT INTO users(id,login_id,password_hash,name) VALUES(?,?,?,?)',id,id,'fixture',id===owner?'Private health owner':'Other');
  tokens={};for(const id of [owner,other])tokens[id]=await issueSession(db,id);
  now=Date.now();vi.spyOn(Date,'now').mockImplementation(()=>now);
});

suite('GPX private storage and explicitly shared geometry: actual SQL',()=>{
  it('requires authentication, current consent and separate literal GPS consent',async()=>{
    expect((await req('/routes','POST',routePayload(0),null)).status).toBe(401);expect((await community(null)).response.status).toBe(401);
    expect((await req('/routes','POST',routePayload(0))).status).toBe(409);const rev=await enable();
    for(const p of [routePayload(rev,{storage_consent:false}),routePayload(rev,{shared:true}),routePayload(rev,{user_id:other}),routePayload(rev,{started_at_ms:now-31*86400000}),routePayload(rev,{ended_at_ms:now+1}),routePayload(rev,{source_id:'evil'}),routePayload(rev,{segments:[[[35,139],[36,140]]]}),routePayload(rev,{segments:[[[90,139],[90,139.01]]]})])expect((await req('/routes','POST',p)).status).toBe(400);
    expect((await req('/routes','POST',routePayload(rev))).status).toBe(200);expect((await routes()).routes).toHaveLength(1);expect((await routes(other)).routes).toEqual([]);expect((await community()).data.routes).toEqual([]);
  });
  it('returns only server-masked anonymous geometry after explicit share; private endpoints/times never leak',async()=>{
    let rev=await enable();await req('/routes','POST',routePayload(rev));rev++;
    expect((await req('/routes/'+'a'.repeat(64),'PUT',{revision:rev,shared:true},other)).status).toBe(409);
    expect((await req('/routes/'+'a'.repeat(64),'PUT',{revision:rev,shared:true})).status).toBe(200);rev++;
    const {response,data}=await community();expect(response.headers.get('Cache-Control')).toContain('no-store');expect(externalRoutePublicViewSchema.safeParse(data).success).toBe(true);expect(data.routes).toHaveLength(1);
    const encoded=JSON.stringify(data);for(const secret of [owner,'route_id','started_at_ms','ended_at_ms','Private health owner'])expect(encoded).not.toContain(secret);
    const publicPoints=data.routes[0].segments.flat();for(const point of publicPoints){expect(externalRouteMeters(point,[35,139])).toBeGreaterThan(500);expect(externalRouteMeters(point,[35,139.04])).toBeGreaterThan(500);}
    expect((await routes()).routes[0].segments[0][0]).toEqual([35,139]);
    await req('/routes/'+'a'.repeat(64),'PUT',{revision:rev,shared:false});expect((await community()).data.routes).toEqual([]);
  });
  it('hides short routes, caps public pages and enforces viewport limits',async()=>{
    let rev=await enable();await req('/routes','POST',routePayload(rev,{segments:[[[35,139],[35,139.001]]]}));rev++;
    expect((await routes()).routes[0].can_share).toBe(false);expect((await req('/routes/'+'a'.repeat(64),'PUT',{revision:rev,shared:true})).status).toBe(409);
    expect((await req('/routes/community?south=30&north=40&west=130&east=140')).status).toBe(400);
    await req('/routes','POST',routePayload(rev));rev++;await req('/routes/'+'a'.repeat(64),'PUT',{revision:rev,shared:true});
    for(let i=0;i<51;i++)sql(`INSERT INTO external_running_routes SELECT user_id,?,source_id,started_at_ms,ended_at_ms,distance_m,geometry_json,public_geometry_json,shared,south,north,west,east FROM external_running_routes WHERE route_id=?`,i.toString(16).padStart(64,'0'),'a'.repeat(64));
    const c=await community();expect(c.data.routes).toHaveLength(50);expect(c.data.truncated).toBe(true);
    expect((await(await req('/routes/community?south=36&north=36.2&west=140&east=140.2')).json() as any).routes).toEqual([]);
  });
  it('enforces50route quota, idempotent replacement is private, CSV and Health Connect preserve routes',async()=>{
    let rev=await enable();await req('/routes','POST',routePayload(rev));rev++;await req('/routes/'+'a'.repeat(64),'PUT',{revision:rev,shared:true});rev++;
    await req('/routes','POST',routePayload(rev));rev++;expect((await routes()).routes).toHaveLength(1);expect((await community()).data.routes).toEqual([]);
    await req('/sync','PUT',snapshot(rev));rev++;expect((await routes()).routes).toHaveLength(1);
    await req('/import','PUT',{provider:'runkeeper_csv',revision:rev,records:[]});rev++;expect((await routes()).routes).toHaveLength(1);
    for(let i=0;i<49;i++)sql(`INSERT INTO external_running_routes SELECT user_id,?,source_id,started_at_ms,ended_at_ms,distance_m,geometry_json,public_geometry_json,shared,south,north,west,east FROM external_running_routes WHERE route_id=?`,i.toString(16).padStart(64,'0'),'a'.repeat(64));
    expect((await req('/routes','POST',routePayload(rev,{route_id:'b'.repeat(64)}))).status).toBe(409);expect((await routes()).routes).toHaveLength(50);
    expect((await req('/routes','POST',routePayload(rev))).status).toBe(200);
  });
  it.each([false,true])('does not resurrect GPX across concurrent withdrawal and stale replay (%s)',async reverse=>{
    const rev=await enable();const tasks=reverse?['route','withdraw']:['withdraw','route'];const result=await Promise.all(tasks.map(t=>t==='route'?req('/routes','POST',routePayload(rev)):req('/consent','PUT',{revision:rev,enabled:false})));expect(result.map(r=>r.status).sort()).toEqual([200,409]);
    const latest=await view();if(latest.enabled)await req('/consent','PUT',{revision:latest.revision,enabled:false});
    expect((await routes()).routes).toEqual([]);expect((await community()).data.routes).toEqual([]);await enable();expect((await req('/routes','POST',routePayload(rev))).status).toBe(409);
  });
  it('restricts deletion to owner, prevents replay and leaves every game table unchanged',async()=>{
    const before=one('SELECT * FROM users WHERE id=?',owner);let rev=await enable();await req('/routes','POST',routePayload(rev));rev++;
    expect((await req('/routes/'+'a'.repeat(64),'DELETE',{revision:rev},other)).status).toBe(409);
    expect((await req('/routes/'+'a'.repeat(64),'DELETE',{revision:rev})).status).toBe(200);expect((await req('/routes','POST',routePayload(rev))).status).toBe(409);expect((await routes()).routes).toEqual([]);
    expect(one('SELECT * FROM users WHERE id=?',owner)).toEqual(before);for(const table of ['territories','running_sessions','team_battle_run_scores','running_course_completions','external_running_records','running_place_passages'])expect(one('SELECT COUNT(*) n FROM '+table).n).toBe(0);
  });
  it('rolls back failed inserts and clears expired/cascaded geometry',async()=>{
    const rev=await enable();native.exec("CREATE TRIGGER reject_route BEFORE INSERT ON external_running_routes WHEN NEW.route_id='"+'b'.repeat(64)+"' BEGIN SELECT RAISE(ABORT,'fixture');END");expect((await req('/routes','POST',routePayload(rev,{route_id:'b'.repeat(64)}))).status).toBe(500);expect((await routes()).revision).toBe(rev);
    expect((await req('/routes','POST',routePayload(rev))).status).toBe(200);now+=31*86400000;expect((await routes()).routes).toEqual([]);await purgeExternalRunning(db,now);expect(one('SELECT COUNT(*) n FROM external_running_routes').n).toBe(0);
    now-=31*86400000;await req('/routes','POST',routePayload(rev+1));sql('DELETE FROM users WHERE id=?',owner);expect(one('SELECT COUNT(*) n FROM external_running_routes').n).toBe(0);expect(all('PRAGMA foreign_key_check')).toEqual([]);
  });
});
afterEach(()=>{native?.close();vi.restoreAllMocks();vi.unstubAllGlobals();});
suite('registration-free contributed routes: real SQL, consent and moderation',()=>{
  it('stores masked geometry only, pending until admin publishes; withdrawal removes it from feed and blocks retries',async()=>{
    const p=await donorPayload(),before=one('SELECT * FROM users WHERE id=?',owner);
    expect((await contribution('',p)).status).toBe(201);const row=one('SELECT * FROM route_contributions');
    expect(row.public_geometry_json).not.toBe(JSON.stringify(p.segments));expect(JSON.parse(row.public_geometry_json)[0][0]).not.toEqual(p.segments[0][0]);
    expect(row.deletion_hash).not.toBe(donorKey);expect(Object.keys(row)).not.toContain('started_at_ms');expect((await community()).data.routes).toEqual([]);
    expect((await review('', 'GET',undefined,null)).status).toBe(401);expect((await review()).status).toBe(403);
    sql("UPDATE users SET role='admin' WHERE id=?",owner);
    const list=await(await review()).json() as any;expect(list.routes).toHaveLength(1);expect(JSON.stringify(list)).not.toContain('deletion_hash');
    expect((await review('/'+p.id,'PUT',{revision:0,decision:'publish'})).status).toBe(200);
    const feed=(await community()).data;expect(feed.routes).toHaveLength(1);expect(feed.routes[0].origin).toBe('contributed');expect(externalRoutePublicViewSchema.safeParse(feed).success).toBe(true);
    for(const hidden of [p.id,donorKey,p.deletion_hash,'consented_at_ms','expires_at_ms'])expect(JSON.stringify(feed)).not.toContain(hidden);
    const key={id:p.id,deletion_key:donorKey};expect((await contribution('/status',key)).status).toBe(200);
    expect((await contribution('/withdraw',key)).status).toBe(200);expect((await community()).data.routes).toEqual([]);expect((await contribution('',p)).status).toBe(410);
    expect((await review('/'+p.id,'PUT',{revision:1,decision:'publish'})).status).toBe(409);
    expect(one('SELECT COUNT(*) n FROM route_contributions').n).toBe(0);expect(one('SELECT * FROM users WHERE id=?',owner)).toEqual({...before,role:'admin'});
    for(const table of ['territories','running_sessions','team_battle_run_scores','running_course_completions','external_running_records','running_place_passages'])expect(one('SELECT COUNT(*) n FROM '+table).n).toBe(0);
  });
  it('requires explicit current consent, safe route and bounded request; wrong keys cannot discover/delete',async()=>{
    const p=await donorPayload();for(const bad of [{...p,ownership_confirm:false},{...p,storage_consent:false},{...p,public_consent:false},{...p,consent_version:0},{...p,source_id:'watch.app'},{...p,shared:true},{...p,ended_at_ms:now+1},{...p,started_at_ms:now-31*86400000},{...p,segments:[[[35,139],[36,140]]]},{...p,segments:[[[35,139],[35,139.001]]]}])expect((await contribution('',bad)).status).toBe(400);
    expect((await contribution('',{...p,extra:'x'.repeat(100000)})).status).toBe(413);expect(one('SELECT COUNT(*) n FROM route_contributions').n).toBe(0);
    await contribution('',p);for(const path of ['/status','/withdraw']){expect((await contribution(path,{id:p.id,deletion_key:'e'.repeat(64)})).status).toBe(404);expect((await contribution(path,{id:p.id})).status).toBe(400);}
    expect(one('SELECT COUNT(*) n FROM route_contributions').n).toBe(1);
  });
  it('supports uncertain-upload retries without quota use, duplicate copies, resurrection or stale approval',async()=>{
    const p=await donorPayload();expect((await contribution('',p)).status).toBe(201);const used=one("SELECT used FROM route_contribution_limits WHERE key='global'").used;
    expect((await contribution('',p)).status).toBe(200);expect(one("SELECT used FROM route_contribution_limits WHERE key='global'").used).toBe(used);
    expect((await contribution('',{...p,id:randomUUID()})).status).toBe(409);expect((await contribution('',{...p,deletion_hash:'f'.repeat(64)})).status).toBe(409);
    sql("UPDATE users SET role='admin' WHERE id=?",owner);expect((await review('/'+p.id,'PUT',{revision:0,decision:'hide'})).status).toBe(200);expect((await review('/'+p.id,'PUT',{revision:0,decision:'publish'})).status).toBe(409);
    expect((await contribution('',p)).status).toBe(200);expect((await community()).data.routes).toEqual([]);
    expect((await review('/'+p.id,'PUT',{revision:1,decision:'delete'})).status).toBe(200);expect((await contribution('',p)).status).toBe(410);
  });
  it('serializes concurrent approval/withdrawal and retry/withdrawal without restoring a deleted route',async()=>{
    sql("UPDATE users SET role='admin' WHERE id=?",owner);const p=await donorPayload();await contribution('',p);
    await Promise.all([review('/'+p.id,'PUT',{revision:0,decision:'publish'}),contribution('/withdraw',{id:p.id,deletion_key:donorKey}),contribution('',p)]);
    expect(one('SELECT COUNT(*) n FROM route_contributions').n).toBe(0);expect((await community()).data.routes).toEqual([]);expect((await contribution('',p)).status).toBe(410);
  });
  it('enforces durable network/global limits and rolling expiry without a per-request IP row after global exhaustion',async()=>{
    for(let i=0;i<5;i++)expect((await contribution('',await donorPayload(i))).status).toBe(201);
    expect((await contribution('',await donorPayload(6))).status).toBe(429);
    sql("UPDATE route_contribution_limits SET used=100 WHERE key='global'");const size=one('SELECT COUNT(*) n FROM route_contribution_limits').n;
    expect((await contribution('',await donorPayload(7),'192.0.2.9')).status).toBe(429);expect(one('SELECT COUNT(*) n FROM route_contribution_limits').n).toBe(size);
    now+=86400000;expect((await contribution('',await donorPayload(8),'192.0.2.9')).status).toBe(201);
    now+=8*86400000;expect((await contribution('/status',{id:one('SELECT id FROM route_contributions LIMIT 1').id,deletion_key:donorKey})).status).toBe(404);await purgeRouteContributions(db,now);expect(one('SELECT COUNT(*) n FROM route_contributions').n).toBe(0);
  });
  it('paginates admin review, retains hidden state and excludes expired published routes even before cleanup',async()=>{
    sql("UPDATE users SET role='admin' WHERE id=?",owner);const p=await donorPayload();await contribution('',p);
    for(let i=0;i<30;i++)sql(`INSERT INTO route_contributions(id,deletion_hash,fingerprint,source_id,public_geometry_json,consent_version,consented_at_ms,expires_at_ms,south,north,west,east) SELECT ?,deletion_hash,?,source_id,public_geometry_json,consent_version,consented_at_ms,expires_at_ms,south,north,west,east FROM route_contributions WHERE id=?`,randomUUID(),String(i),p.id);
    const page=await(await review()).json() as any;expect(page.routes).toHaveLength(25);expect(page.next_before).toBeGreaterThan(0);expect((await(await review('?before='+page.next_before)).json() as any).routes).toHaveLength(6);
    await review('/'+p.id,'PUT',{revision:0,decision:'publish'});now+=8*86400000;expect((await community()).data.routes).toHaveLength(1);await purgeRouteContributions(db,now);expect(one('SELECT COUNT(*) n FROM route_contributions').n).toBe(1);
    await review('/'+p.id,'PUT',{revision:1,decision:'hide'});expect((await community()).data.routes).toEqual([]);await review('/'+p.id,'PUT',{revision:2,decision:'publish'});now+=23*86400000;expect((await community()).data.routes).toEqual([]);await purgeRouteContributions(db,now);expect(one('SELECT COUNT(*) n FROM route_contributions').n).toBe(0);
  });
});
suite('external health running: private reference-only actual SQL',()=>{
  const fileRecord=(p={})=>record({source_id:'file.runkeeper',...p});
  // Requests intentionally include malformed records to exercise validation.
  const filePayload=(revision:number,records:unknown[]=[fileRecord()])=>({provider:'runkeeper_csv',revision,records});
  it('imports consented CSV privately and isolates replacement from Health Connect in both directions',async()=>{
    expect((await req('/import','PUT',filePayload(0),null)).status).toBe(401);
    expect((await req('/import','PUT',filePayload(0))).status).toBe(409);
    let rev=await enable();const file=fileRecord(),health=record();
    expect((await req('/import','PUT',filePayload(rev,[file]))).status).toBe(200);rev++;
    expect((await req('/sync','PUT',snapshot(rev,[health]))).status).toBe(200);rev++;
    expect((await view()).records).toHaveLength(2);
    expect((await req('/import','PUT',filePayload(rev,[{...file,distance_m:6000}]))).status).toBe(200);rev++;
    expect((await view()).records).toEqual(expect.arrayContaining([health,{...file,distance_m:6000}]));
    expect((await req('/import','PUT',filePayload(rev-1,[file]))).status).toBe(409);
    expect((await req('/import','PUT',filePayload(rev,[{...file,distance_m:6000}]))).status).toBe(200);rev++;
    expect((await view()).records).toHaveLength(2);expect((await view(other)).records).toEqual([]);
    expect((await req('/sync','PUT',snapshot(rev,[]))).status).toBe(200);expect((await view()).records).toHaveLength(1);
  });
  it('rejects CSV source spoofing, forged game fields, duplicates, future/expired data without mutation',async()=>{
    const rev=await enable(),before=await view(),a=fileRecord();
    for(const payload of [filePayload(rev,[record()]),{...filePayload(rev),team_id:'forged'},filePayload(rev,[{...a,steps:123}]),filePayload(rev,[a,a]),filePayload(rev,[{...a,ended_at_ms:now+1}]),filePayload(rev,[{...a,started_at_ms:now-EXTERNAL_RUNNING_WINDOW_MS-1}])])expect((await req('/import','PUT',payload)).status).toBe(400);
    expect((await req('/sync','PUT',snapshot(rev,[a]))).status).toBe(400);expect(await view()).toEqual(before);
  });
  it('enforces the500-record combined ceiling atomically for either provider',async()=>{
    let rev=await enable();const health=Array.from({length:499},()=>record()),file=fileRecord();
    expect((await req('/sync','PUT',snapshot(rev,health))).status).toBe(200);rev++;
    expect((await req('/import','PUT',filePayload(rev,[file]))).status).toBe(200);rev++;
    const before=await view();expect(before.records).toHaveLength(500);
    expect((await req('/import','PUT',filePayload(rev,[file,fileRecord()]))).status).toBe(409);
    expect((await req('/sync','PUT',snapshot(rev,[...health,record()]))).status).toBe(409);expect(await view()).toEqual(before);
  });
  it('guards concurrent provider writers and deletes both providers on withdrawal',async()=>{
    let rev=await enable();const result=await Promise.all([req('/import','PUT',filePayload(rev)),req('/sync','PUT',snapshot(rev))]);
    expect(result.map(r=>r.status).sort()).toEqual([200,409]);rev++;
    expect((await req('/consent','PUT',{enabled:false,revision:rev})).status).toBe(200);
    expect((await view()).records).toEqual([]);expect((await req('/import','PUT',filePayload(rev))).status).toBe(409);
  });
  it('rolls back failed CSV writes and never modifies gameplay or lifetime mileage',async()=>{
    let rev=await enable();const a=fileRecord(),user=one('SELECT * FROM users WHERE id=?',owner);expect((await req('/import','PUT',filePayload(rev,[a]))).status).toBe(200);rev++;
    const before=await view();
    native.exec("CREATE TRIGGER fixture_reject_csv BEFORE INSERT ON external_running_records WHEN NEW.record_id='bad-file' BEGIN SELECT RAISE(ABORT,'fixture failure');END");
    expect((await req('/import','PUT',filePayload(rev,[fileRecord({record_id:'bad-file'})]))).status).toBe(500);expect(await view()).toEqual(before);
    expect(one('SELECT * FROM users WHERE id=?',owner)).toEqual(user);
    for(const table of ['running_sessions','territories','team_battle_run_scores','running_course_completions'])expect(one('SELECT COUNT(*) n FROM '+table).n).toBe(0);
  });
  it.each([false,true])('does not restore CSV after concurrent consent withdrawal (reverse=%s)',async reverse=>{
    const rev=await enable(),operations=reverse?['import','consent']:['consent','import'];
    const responses=await Promise.all(operations.map(kind=>kind==='import'?req('/import','PUT',filePayload(rev)):req('/consent','PUT',{enabled:false,revision:rev})));
    expect(responses.map(r=>r.status).sort()).toEqual([200,409]);
    const latest=await view();if(latest.enabled)expect((await req('/consent','PUT',{enabled:false,revision:latest.revision})).status).toBe(200);
    expect((await req('/import','PUT',filePayload(rev))).status).toBe(409);expect((await view()).records).toEqual([]);
  });
  it('requires real sessions and explicit separate default-off storage consent',async()=>{
    for(const [path,method,body] of [['','GET',undefined],['/consent','PUT',{enabled:true,revision:0}],['/sync','PUT',snapshot(0)]] as const)expect((await req(path,method,body,null)).status).toBe(401);
    expect(await view()).toMatchObject({enabled:false,revision:0,records:[],synced_at_ms:null});
    expect((await req('/sync','PUT',snapshot(0))).status).toBe(409);expect(one('SELECT COUNT(*) n FROM external_running_records').n).toBe(0);
    const revision=await enable();expect((await req('/sync','PUT',snapshot(revision))).status).toBe(200);
    expect(one('SELECT share_place_trends FROM users WHERE id=?',owner).share_place_trends).toBe(0);
    expect(one('SELECT COUNT(*) n FROM running_place_passages').n).toBe(0);
  });
  it('bounds input and rejects forged game eligibility, source injection and old/partial snapshots without deleting saved data',async()=>{
    let revision=await enable();expect((await req('/sync','PUT',snapshot(revision))).status).toBe(200);revision++;
    const before=await view();
    for(const payload of [{...snapshot(revision),team_id:'team'},{...snapshot(revision),records:[record({course_laps:1})]},{...snapshot(revision),records:[record({distance_m:-1})]},{...snapshot(revision),records:[record({source_id:'<script>'})]},
      {...snapshot(revision),window_end_ms:now-3600000,window_start_ms:now-EXTERNAL_RUNNING_WINDOW_MS-3600000},{...snapshot(revision),records:[record({ended_at_ms:now+1})]}])expect((await req('/sync','PUT',payload)).status).toBe(400);
    expect(await view()).toEqual(before);
    expect((await req('/sync','PUT',{...snapshot(revision),records:Array(501).fill(record())})).status).toBe(400);
    expect((await req('/sync','PUT',{padding:'x'.repeat(270000)})).status).toBe(413);
    expect(await view()).toEqual(before);
  });
  it('replaces corrections/deletions, deduplicates repeats and rejects a replay or concurrent stale writer',async()=>{
    let rev=await enable();const a=record(),copy=record({distance_m:4990,source_id:'phone.app'});
    expect((await req('/sync','PUT',snapshot(rev,[a,copy]))).status).toBe(200);rev++;
    expect(externalRunningDisplay((await view()).records)).toMatchObject({distance_m:5000,omitted:1});
    expect((await req('/sync','PUT',snapshot(rev-1,[]))).status).toBe(409);expect((await view()).records).toHaveLength(2);
    expect((await req('/sync','PUT',snapshot(rev,[{...a,distance_m:4500}]))).status).toBe(200);rev++;
    expect((await view()).records).toMatchObject([{distance_m:4500}]);
    const r=await Promise.all([req('/sync','PUT',snapshot(rev,[{...a,distance_m:4000}])),req('/sync','PUT',snapshot(rev,[]))]);expect(r.map(x=>x.status).sort()).toEqual([200,409]);
    expect((await view()).records).toMatchObject(r[0].status===200?[{distance_m:4000}]:[]);rev++;
    expect((await req('/sync','PUT',snapshot(rev,[]))).status).toBe(200);expect((await view()).records).toEqual([]);
  });
  it('withdraws atomically and cannot restore old health data after off/on even with stale sync',async()=>{
    let rev=await enable();await req('/sync','PUT',snapshot(rev));rev++;
    expect((await req('/consent','PUT',{enabled:false,revision:rev})).status).toBe(200);rev++;
    expect(await view()).toMatchObject({enabled:false,records:[],synced_at_ms:null});expect(one('SELECT COUNT(*) n FROM external_running_records').n).toBe(0);
    expect((await req('/sync','PUT',snapshot(rev-1))).status).toBe(409);await enable();rev++;
    expect((await req('/sync','PUT',snapshot(rev-2))).status).toBe(409);expect((await view()).records).toEqual([]);
    expect((await req('/sync','PUT',snapshot(rev))).status).toBe(200);
  });
  it('never resurrects data when withdrawal races a foreground import',async()=>{
    for(const reverse of [false,true]){
      const rev=await enable();
      const operations=reverse?['sync','consent']:['consent','sync'];
      const r=await Promise.all(operations.map(kind=>kind==='consent'?req('/consent','PUT',{enabled:false,revision:rev}):req('/sync','PUT',snapshot(rev))));
      expect(r.map(x=>x.status).sort()).toEqual([200,409]);
      const withdrawal=r[operations.indexOf('consent')],latest=await view();
      if(withdrawal.status===200)expect(latest).toMatchObject({enabled:false,records:[]});
      else{expect(latest.enabled).toBe(true);expect((await req('/consent','PUT',{enabled:false,revision:latest.revision})).status).toBe(200);}
      expect((await req('/sync','PUT',snapshot(rev))).status).toBe(409);
      expect(await view()).toMatchObject({enabled:false,records:[]});expect(one('SELECT COUNT(*) n FROM external_running_records').n).toBe(0);
    }
  });
  it('never exposes owner data to friends, teammates, administrator or query-parameter impersonation',async()=>{
    await req('/sync','PUT',snapshot(await enable()));sql("UPDATE users SET role='admin',territory_map_visibility='friends' WHERE id=?",other);
    sql('INSERT INTO friends(user_id,friend_id) VALUES(?,?),(?,?)',owner,other,other,owner);
    expect((await view(other)).records).toEqual([]);
    const own=await req();expect(own.headers.get('Cache-Control')).toContain('no-store');expect(own.headers.get('Cache-Control')).toContain('private');
    expect((await(await req('?user_id='+owner,'GET',undefined,other)).json() as any).records).toEqual([]);
    expect((await req('/'+owner,'GET',undefined,other)).status).toBe(404);
    expect((await req('/sync','PUT',{...snapshot(0),user_id:owner},other)).status).toBe(400);
    const publicMap=await app.request('/api/territories?scope=all',{}, {DB:db} as any);expect(JSON.stringify(await publicMap.json())).not.toContain('watch.app');
  });
  it('leaves all game/step/mileage/reward data identical even for large imported distances',async()=>{
    const tables=['running_sessions','running_motion','running_course_completions','course_cosmetic_unlocks','territories','exercise_logs','team_battle_run_scores','running_place_passages'];
    const existing=tables.filter(t=>one("SELECT name FROM sqlite_master WHERE type='table' AND name=?",t));
    const state=()=>JSON.stringify([one('SELECT * FROM users WHERE id=?',owner),...existing.map(t=>all('SELECT * FROM '+t))]);const before=state(),title=getRunningTitleProgress(0);
    const records=[record({distance_m:300000}),record({distance_m:200000,started_at_ms:now-80000000,ended_at_ms:now-70000000})];
    await req('/sync','PUT',snapshot(await enable(),records));expect(state()).toBe(before);expect(getRunningTitleProgress(0)).toEqual(title);
    const r=await app.request('/api/running/sessions/'+records[0].record_id+'/complete',{method:'POST',headers:{Authorization:'Bearer '+tokens[owner],'Content-Type':'application/json'},body:JSON.stringify({distance_m:300000,duration_sec:40000})},{DB:db} as any);expect(r.status).toBe(404);expect(state()).toBe(before);
  });
  it('rolls back the full snapshot if storage fails and never reports a partial successful import',async()=>{
    let rev=await enable();await req('/sync','PUT',snapshot(rev));rev++;const before=await view();
    native.exec("CREATE TRIGGER fixture_reject_external BEFORE INSERT ON external_running_records BEGIN SELECT RAISE(ABORT,'fixture failure');END");
    expect((await req('/sync','PUT',snapshot(rev))).status).toBe(500);expect(await view()).toEqual(before);
  });
  it('hides and purges expired records and removes imported data with the account',async()=>{
    expect(all('EXPLAIN QUERY PLAN DELETE FROM external_running_records WHERE started_at_ms<?',now).some((row:any)=>String(row.detail).includes('idx_external_running_retention'))).toBe(true);
    await req('/sync','PUT',snapshot(await enable()));now+=EXTERNAL_RUNNING_WINDOW_MS;
    expect((await view()).records).toEqual([]);await purgeExternalRunning(db,now);expect(one('SELECT COUNT(*) n FROM external_running_records').n).toBe(0);
    sql('DELETE FROM users WHERE id=?',owner);expect(one('SELECT COUNT(*) n FROM external_running_links').n).toBe(0);expect(all('PRAGMA foreign_key_check')).toEqual([]);
  });
});

suite('temporary route proposals: actual SQL budgets and no location persistence',()=>{
  const input=()=>({start:[35,139] as [number,number],target_m:5000,located_at_ms:now,location_consent:true as const});
  const proposalRequest=(body:unknown=input(),user:string|null=owner)=>app.request('/api/running/route-proposal',{method:'POST',headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+tokens[user]}:{})},body:JSON.stringify(body)},{DB:db} as any);
  function providerReply(ratio=1,mode='walking'){
    const s=input().start,dy=5000*ratio/4/111195,dx=dy/Math.cos(s[0]*Math.PI/180),coords:[number,number][]=[s,[s[0]+dy,s[1]],[s[0]+dy,s[1]+dx],[s[0],s[1]+dx],s];
    return {code:'Ok',waypoints:Array.from({length:4},()=>({distance:0,location:[s[1],s[0]]})),routes:[{distance:externalRouteDistance([coords]),geometry:{type:'LineString',coordinates:coords.map(p=>[p[1],p[0]])},legs:Array.from({length:3},()=>({steps:[{mode}]}))}]};
  }
  it('requires valid auth, location consent, bounded input and a fresh GPS fix before any outbound call',async()=>{
    const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
    expect((await proposalRequest(input(),null)).status).toBe(401);
    for(const p of [{...input(),location_consent:false},{...input(),target_m:20001},{...input(),target_m:0},{...input(),start:[91,139]},{...input(),located_at_ms:now-61000},{...input(),located_at_ms:now+31000},{...input(),user_id:other}])expect((await proposalRequest(p)).status).toBe(400);
    expect((await proposalRequest({padding:'x'.repeat(3000)})).status).toBe(413);expect(fetcher).not.toHaveBeenCalled();expect(one('SELECT COUNT(*) n FROM route_proposal_limits').n).toBe(0);
  });
  it('returns a pedestrian loop from fixed provider without saving any route/position/game data',async()=>{
    const before=one('SELECT * FROM users WHERE id=?',owner);const fetcher=vi.fn(async (_url:RequestInfo|URL,_init?:RequestInit)=>Response.json(providerReply()));vi.stubGlobal('fetch',fetcher);
    const r=await proposalRequest();expect(r.status).toBe(200);expect(r.headers.get('Cache-Control')).toContain('no-store');const data=routeProposalSchema.parse(await r.json());expect(data.within_target).toBe(true);expect(data.coordinates[0]).toEqual(input().start);expect(data.coordinates.at(-1)).toEqual(input().start);
    expect(fetcher).toHaveBeenCalledTimes(1);expect(String(fetcher.mock.calls[0][0])).toContain('routing.openstreetmap.de/routed-foot/');
    expect(one('SELECT * FROM users WHERE id=?',owner)).toEqual(before);for(const table of ['external_running_routes','running_sessions','territories','team_battle_run_scores','running_course_completions','external_running_records','running_place_passages'])expect(one('SELECT COUNT(*) n FROM '+table).n).toBe(0);
    const persisted=JSON.stringify(all('SELECT * FROM route_proposal_limits'));expect(persisted).not.toContain('coordinates');expect(all('PRAGMA table_info(route_proposal_limits)').map((r:any)=>r.name)).toEqual(['key','user_id','next_at_ms','day_key','used']);
  });
  it('enforces shared provider pacing and independent user/day ceilings durably',async()=>{
    await claimRouteBudget(db,owner,now);await expect(claimRouteBudget(db,owner,now)).rejects.toMatchObject({status:429});await claimRouteBudget(db,other,now);
    await claimRouteBudget(db,null,now);await expect(claimRouteBudget(db,null,now+1099)).rejects.toMatchObject({status:429});await claimRouteBudget(db,null,now+1100);
    for(let i=1;i<20;i++)await claimRouteBudget(db,owner,now+i*30000);await expect(claimRouteBudget(db,owner,now+21*30000)).rejects.toMatchObject({status:429});
    await claimRouteBudget(db,owner,(Math.floor(now/86400000)+1)*86400000);expect(one('SELECT used FROM route_proposal_limits WHERE user_id=?',owner).used).toBe(1);
    sql("UPDATE route_proposal_limits SET used=500,next_at_ms=0 WHERE key='provider'");await expect(claimRouteBudget(db,null,now+2000)).rejects.toMatchObject({status:429});
  });
  it('admits only one concurrent request and cascades only user metadata on account deletion',async()=>{
    const result=await Promise.allSettled([claimRouteBudget(db,owner,now),claimRouteBudget(db,owner,now)]);expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);await claimRouteBudget(db,null,now);sql('DELETE FROM users WHERE id=?',owner);expect(one('SELECT COUNT(*) n FROM route_proposal_limits WHERE user_id IS NOT NULL').n).toBe(0);expect(one("SELECT COUNT(*) n FROM route_proposal_limits WHERE key='provider'").n).toBe(1);
  });
  it('adjusts candidate distance, caps attempts and never accepts a wildly wrong route',async()=>{
    let calls=0,clock=now;const fetcher=vi.fn(async()=>Response.json(providerReply(++calls===1?1.6:1)));
    const result=await generateRouteProposal(db,input(),undefined,{fetcher,now:()=>clock,random:()=>.2,sleep:async ms=>{clock+=ms;}});expect(result.within_target).toBe(true);expect(fetcher).toHaveBeenCalledTimes(2);
    sql('DELETE FROM route_proposal_limits');calls=0;await expect(generateRouteProposal(db,input(),undefined,{fetcher:async()=>{calls++;return Response.json(providerReply(2));},now:()=>clock,sleep:async ms=>{clock+=ms;}})).rejects.toMatchObject({status:503});expect(calls).toBe(3);
  });
  it('marks a usable approximate distance honestly and rejects ferries, car routes and invalid geometry',async()=>{
    let clock=now;const p=await generateRouteProposal(db,input(),undefined,{fetcher:async()=>Response.json(providerReply(1.25)),now:()=>clock,sleep:async ms=>{clock+=ms;}});expect(p.within_target).toBe(false);
    for(const mode of ['ferry','driving']){sql('DELETE FROM route_proposal_limits');await expect(generateRouteProposal(db,input(),undefined,{fetcher:async()=>Response.json(providerReply(1,mode)),now:()=>clock,sleep:async ms=>{clock+=ms;}})).rejects.toMatchObject({status:503});}
    sql('DELETE FROM route_proposal_limits');const invalid=providerReply();invalid.routes[0].geometry.coordinates[1]=[0,0];await expect(generateRouteProposal(db,input(),undefined,{fetcher:async()=>Response.json(invalid),now:()=>clock,sleep:async ms=>{clock+=ms;}})).rejects.toMatchObject({status:503});
  });
  it('honors upstream cooldown with no retry or coordinates in errors',async()=>{
    let calls=0;const fetcher=async()=>{calls++;return new Response('provider detail',{status:429,headers:{'Retry-After':'120'}});};
    await expect(generateRouteProposal(db,input(),undefined,{fetcher,now:()=>now})).rejects.toMatchObject({status:429,retrySeconds:120});expect(calls).toBe(1);expect(one("SELECT next_at_ms FROM route_proposal_limits WHERE key='provider'").next_at_ms).toBe(now+120000);
    await expect(claimRouteBudget(db,null,now+1000)).rejects.toMatchObject({status:429});
  });
  it('rejects oversized/malformed/downstream failures and stops after cancellation',async()=>{
    const abort=new AbortController();abort.abort();const noCall=vi.fn();await expect(generateRouteProposal(db,input(),abort.signal,{fetcher:noCall})).rejects.toMatchObject({status:400});expect(noCall).not.toHaveBeenCalled();
    for(const response of [new Response('x'.repeat(2*1024*1024+1)),new Response('broken JSON'),new Response('',{status:503}),new Response('',{status:302,headers:{Location:'https://untrusted.invalid/'}})]){sql('DELETE FROM route_proposal_limits');const fetcher=vi.fn(async (_url:RequestInfo|URL,options?:RequestInit)=>{expect(options?.redirect).toBe('manual');return response;});await expect(generateRouteProposal(db,input(),undefined,{fetcher})).rejects.toMatchObject({status:503});expect(fetcher).toHaveBeenCalledTimes(1);}
  });
});
