/** Full API smoke against disposable real workerd/D1/KV, never production.
 * --serve keeps the same isolated database available for manual browser QA.
 * Credentials are random fixture-only values, saved only to an ignored local file.
 */
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtemp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { Miniflare, Log, LogLevel } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';

const root = resolve(import.meta.dirname, '..');
const evidenceDir = join(root, '.android-local', 'verification-20261127');
await mkdir(evidenceDir, { recursive: true });
const state = await mkdtemp(join(tmpdir(), 'foope-system-qa-'));
console.log(JSON.stringify({ stage: 'bundling', synthetic: true }));
const bundled = await build({ absWorkingDir: root, entryPoints: ['packages/backend/src/index.ts'], bundle: true, format: 'esm', platform: 'browser', write: false });
const runtime = new Miniflare({ modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2024-04-03',
  host: '127.0.0.1', port: process.argv.includes('--serve') ? 8790 : 0,
  d1Databases: { DB: 'foope-system-qa' }, d1Persist: join(state, 'd1'),
  kvNamespaces: { UNIFORM_ASSETS_KV: 'foope-system-qa' }, kvPersist: join(state, 'kv'),
  outboundService: request => {
    const url=new URL(request.url);
    // Only the pedestrian route provider has a deterministic synthetic response.
    // No request leaves this disposable runtime.
    if(url.hostname==='routing.openstreetmap.de'&&url.pathname.startsWith('/routed-foot/route/v1/foot/')){
      const points=url.pathname.split('/').at(-1).split(';').map(p=>p.split(',').map(Number));
      const radians=n=>n*Math.PI/180;
      const distance=points.slice(1).reduce((sum,b,i)=>{const a=points[i],h=Math.sin(radians(b[1]-a[1])/2)**2+Math.cos(radians(a[1]))*Math.cos(radians(b[1]))*Math.sin(radians(b[0]-a[0])/2)**2;return sum+6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));},0);
      return Response.json({code:'Ok',waypoints:points.map(location=>({distance:0,location})),routes:[{distance,geometry:{type:'LineString',coordinates:points},legs:Array.from({length:3},()=>({steps:[{mode:'walking'}]}))}]});
    }
    return new Response('External providers are disabled in this synthetic fixture', { status: 503 });
  },
  log: new Log(LogLevel.ERROR),
});
const cases = [];
const accounts = {};
const headers = (account, extra = {}) => ({ 'Content-Type': 'application/json',
  ...(account ? { Authorization: 'Bearer ' + account.accessToken } : {}),
  ...(account?.uniformAdminToken ? { 'X-Uniform-Admin-Token': account.uniformAdminToken } : {}), ...extra });
async function request(path, account, method = 'GET', body, extraHeaders = {}) {
  const response = await runtime.dispatchFetch('http://foope-qa.invalid/api' + path, {
    method, headers: headers(account, extraHeaders), body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  // In this isolated harness, wait for committed post-response notifications too.
  // External providers remain disabled; production credentials are never loaded.
  await response.waitUntil?.();
  return { status: response.status, data, response };
}
async function verify(name, path, account, expected = 200, method = 'GET', body, predicate) {
  const result = await request(path, account, method, body);
  const passed = (Array.isArray(expected) ? expected : [expected]).includes(result.status) && (!predicate || predicate(result.data));
  cases.push({ name, method, path, status: result.status, passed });
  if (!passed) console.error(JSON.stringify({ failed: name, status: result.status, error: result.data?.error ?? 'Unexpected response shape' }));
  return result.data;
}
async function applyMigrations(db) {
  const migrations = join(root, 'packages/backend/migrations');
  // Keep compound trigger statements intact and execute each file on D1.
  for (const name of (await readdir(migrations)).filter(n => /^\d{4}.*\.sql$/.test(n)).sort()) {
    try {
      const statements = unstable_splitSqlQuery(await readFile(join(migrations, name), 'utf8'));
      assert.ok(statements.length, 'Empty migration: ' + name);
      await db.batch(statements.map(sql => db.prepare(sql)));
    } catch (error) {
      throw new Error('D1 migration failed: ' + name, { cause: error });
    }
  }
}
try {
  console.log(JSON.stringify({ stage: 'initializing-runtime' }));
  await runtime.ready;
  console.log(JSON.stringify({ stage: 'runtime-ready' }));
  const db = await runtime.getD1Database('DB');
  await applyMigrations(db);
  console.log(JSON.stringify({ stage: 'migrations-applied' }));
  await verify('public health', '/health', null, 200, 'GET', undefined, data => data.online === true);
  await verify('anonymous profile denied', '/users/me', null, 401);
  await verify('invalid password denied', '/auth/login', null, 401, 'POST', { loginId: 'qa-missing', password: randomUUID() });
  for (const [key, role] of [['runner', 'user'], ['friend', 'user'], ['opponent', 'user'], ['outsider', 'user'], ['admin', 'admin']]) {
    console.log(JSON.stringify({ stage: 'creating-synthetic-user', fixture: key }));
    const loginId = 'qa-' + key + '-' + randomUUID().slice(0, 8), password = randomUUID();
    const created = await verify(key + ' signup', '/auth/signup', null, 200, 'POST', { loginId, password, name: '[検証専用] ' + key, age: 25 });
    if (!created?.userId) throw new Error('Fixture signup failed');
    if (role === 'admin') await db.prepare('UPDATE users SET role=? WHERE id=?').bind('admin', created.userId).run();
    const session = await verify(key + ' password login', '/auth/login', null, 200, 'POST', { loginId, password }, data => data.success && /^[a-f0-9]{64}$/.test(data.accessToken));
    accounts[key] = { ...session, loginId, password };
  }
  const runner = accounts.runner, friend = accounts.friend, opponent = accounts.opponent, outsider = accounts.outsider, admin = accounts.admin;
  await verify('member admin access denied', '/admin/summary', runner, 403);
  for (const path of ['/users/me', '/missions/today', '/exercises/me', '/meals/history', '/achievements/me', '/notifications', '/friends', '/friends/requests',
    '/teams/me', '/teams', '/teams/battles', '/ranking', '/territories?scope=all', '/territories?scope=mine', '/territories?scope=friends',
    '/uniforms/me', '/uniforms/templates', '/uniform-assets?kind=model', '/running/steps/me', '/running/courses', '/running/rewards',
    '/running/places/preferences',
    '/running/external', '/auth/google/config', '/schedules']) {
    await verify('member read ' + path, path, runner);
  }
  for (const path of ['/running/trends?scope=personal&weeks=4', '/running/trends?scope=community&weeks=8', '/running/places', '/running/places/trends?place_id=imperial-palace-surroundings']) {
    await verify('suspended statistics ' + path, path, runner, 410);
  }
  for (const path of ['/running/trends/preferences', '/running/places/preferences']) {
    await verify('suspended statistics reject opt-in ' + path, path, runner, 410, 'PUT', { sharing: true });
    await verify('suspended statistics allow withdrawal ' + path, path, runner, 200, 'PUT', { sharing: false }, d=>d.sharing===false);
  }
  await verify('field pattern collection includes 32 designs', '/uniform-assets?kind=pattern&category='+encodeURIComponent('サッカー新作'), runner, 200, 'GET', undefined, d=>d.total===32);
  await verify('field emblem collection includes 24 marks', '/uniform-assets?kind=emblem&category='+encodeURIComponent('オリジナル'), runner, 200, 'GET', undefined, d=>d.total===24 && d.items.some(a=>a.id.startsWith('studio-field-emblem-')));
  await verify('club crest collection contains 36 new marks', '/uniform-assets?kind=emblem&category='+encodeURIComponent('クラブ紋章'), runner, 200, 'GET', undefined, d=>d.total===36 && d.items.every(a=>a.id.startsWith('club-crest-')));
  for (const [category,prefix] of [['フットボール伝統','heritage'],['魔法学院','academy'],['近未来部隊','squad']]) {
    await verify(category+' exposes all 12 original marks to players','/uniform-assets?kind=emblem&category='+encodeURIComponent(category),
      runner,200,'GET',undefined,d=>d.total===12 && d.items.length===12 && d.items.every(a=>a.id.startsWith('style-crest-'+prefix+'-')));
  }
  await verify('retired arcade emblems and category are absent from new selections', '/uniform-assets?kind=emblem&category='+encodeURIComponent('レトロアーケード'),
    runner,200,'GET',undefined,d=>d.total===0&&d.items.length===0&&!d.categories.includes('レトロアーケード'));
  const retiredImage=await runtime.dispatchFetch('http://foope-qa.invalid/api/uniform-assets/style-crest-pixel-spacecraft/versions/1/image/full');
  cases.push({name:'retired arcade image remains readable for saved uniforms',passed:retiredImage.status===200&&retiredImage.headers.get('content-type')==='image/png'});
  await retiredImage.arrayBuffer();
  for (const [category,prefix] of [['和の印章','seal'],['モータースポーツ','race'],['アウトドアワッペン','trail'],['クラブスタンダード','match'],['サッカー・クラブ章','pitch'],['魔法学院・寮章','guild'],['近未来・部隊章','unit'],['野生の紋章','wild'],['蒼牙の獣章','frost']]) {
    const count={match:12,wild:16,frost:32}[prefix]??8;
    const pageSize=24;
    const seenIds=new Set();
    for(let offset=0;offset<count;offset+=pageSize){
      const page=offset/pageSize+1;
      const query='/uniform-assets?kind=emblem&limit='+pageSize+'&page='+page+'&category='+encodeURIComponent(category);
      await verify(category+' exposes published marks on page '+page,query,runner,200,'GET',undefined,d=>{
        if(d.total!==count || d.items.length!==Math.min(pageSize,count-offset))return false;
        return d.items.every(({id})=>{
          if(!id.startsWith('style-crest-'+prefix+'-') || seenIds.has(id))return false;
          seenIds.add(id);
          return true;
        });
      });
    }
  }
  await verify('redesigned crest has a new revision', '/uniform-assets/studio-field-emblem-heron-shield/versions/2', runner, 200, 'GET', undefined, d=>d.asset.revision===2);
  await verify('retired basic pattern remains available as a published asset', '/uniform-assets/studio-field-pattern-velocity/versions/1', runner, 200, 'GET', undefined, d=>d.asset.color_mode==='tint');
  await verify('12 football-inspired templates are editable and published', '/uniforms/templates?category='+encodeURIComponent('サッカー着想'), runner, 200, 'GET', undefined, d=>d.total===12 && d.templates.every(t=>t.design.front_pattern.id.startsWith('studio-field-pattern-')&&t.design.emblem==='none'));
  await verify('32 football templates use catalog patterns and original marks', '/uniforms/templates?category='+encodeURIComponent('サッカーユニフォーム'), runner, 200, 'GET', undefined, d=>d.total===32 && d.templates.some(t=>t.design.emblem.id?.startsWith('studio-field-emblem-')));
  for (const [id,size,width,height] of [
    ['studio-field-pattern-paper-crane','full',288,320],
    ['studio-field-pattern-paper-crane','thumbnail',108,120],
    ['studio-field-emblem-heron-shield','full',128,128],
    ['studio-field-emblem-heron-shield','thumbnail',108,108],
  ]) {
    const response = await runtime.dispatchFetch('http://foope-qa.invalid/api/uniform-assets/'+id+'/versions/1/image/'+size);
    const png=Buffer.from(await response.arrayBuffer());
    const passed=response.status===200 && response.headers.get('content-type')==='image/png' &&
      png.length>24 && png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
      png.readUInt32BE(16)===width && png.readUInt32BE(20)===height;
    cases.push({name:id+' '+size+' is a PNG at the expected size',passed,status:response.status});
  }
  const fieldDesign = await db.prepare("SELECT design_json FROM uniform_templates WHERE id='studio-field-kit-wave-fan'").first();
  const fieldKit = JSON.parse(fieldDesign.design_json);
  await verify('field kit pattern and emblem save together', '/uniforms/personal', runner, 200, 'PUT', {design:fieldKit,revision:0});
  await verify('saved field kit retains its selected pattern and emblem versions', '/uniforms/me', runner, 200, 'GET', undefined,
    d=>d.uniforms?.personal.design.front_pattern.id===fieldKit.front_pattern.id && d.uniforms?.personal.design.emblem.id===fieldKit.emblem.id && d.uniforms?.personal.design.emblem.revision===2);
  const externalNow=Date.now(),fileRun={source_id:'file.runkeeper',record_id:'synthetic-csv-run',started_at_ms:externalNow-7200000,ended_at_ms:externalNow-5400000,distance_m:5000};
  const csvPayload=(revision,records=[fileRun])=>({provider:'runkeeper_csv',revision,records});
  await verify('anonymous CSV denied','/running/external/import',null,401,'PUT',csvPayload(0));
  await verify('CSV requires storage consent','/running/external/import',runner,409,'PUT',csvPayload(0));
  await verify('external storage consent','/running/external/consent',runner,200,'PUT',{enabled:true,revision:0});
  await verify('Runkeeper CSV saved on actual D1','/running/external/import',runner,200,'PUT',csvPayload(1));
  await verify('Health Connect preserves CSV','/running/external/sync',runner,200,'PUT',{provider:'health_connect',revision:2,window_start_ms:externalNow-30*86400000,window_end_ms:externalNow,records:[{...fileRun,record_id:'synthetic-health-run',source_id:'com.nike.plusgps',started_at_ms:externalNow-3600000,ended_at_ms:externalNow-1800000}]});
  await verify('both sources persist','/running/external',runner,200,'GET',undefined,data=>data.records.length===2);
  await verify('CSV replay denied','/running/external/import',runner,409,'PUT',csvPayload(1));
  await verify('CSV owner privacy','/running/external',outsider,200,'GET',undefined,data=>data.records.length===0);
  await verify('withdraw CSV and Health Connect','/running/external/consent',runner,200,'PUT',{enabled:false,revision:3});
  await verify('withdrawal deletes all external records','/running/external',runner,200,'GET',undefined,data=>!data.enabled&&data.records.length===0);
  const gpxId='a'.repeat(64),gpx={revision:5,storage_consent:true,route_id:gpxId,source_id:'file.runkeeper',started_at_ms:externalNow-7200000,ended_at_ms:externalNow-3600000,segments:[Array.from({length:41},(_,i)=>[35,139+i*.001])]};
  const gpxFeed='/running/external/routes/community?south=34.9&north=35.1&west=138.9&east=139.2';
  await verify('GPX requires authentication','/running/external/routes',null,401,'POST',gpx);
  await verify('GPX enable existing storage','/running/external/consent',runner,200,'PUT',{enabled:true,revision:4});
  await verify('GPS requires separate consent','/running/external/routes',runner,400,'POST',{...gpx,storage_consent:false});
  await verify('GPX saves on real D1','/running/external/routes',runner,200,'POST',gpx);
  await verify('GPX private by default',gpxFeed,outsider,200,'GET',undefined,d=>d.routes.length===0);
  await verify('GPX owner raw geometry','/running/external/routes',runner,200,'GET',undefined,d=>d.routes[0].segments[0][0][1]===139&&!d.routes[0].shared);
  await verify('GPX cannot share another owner','/running/external/routes/'+gpxId,outsider,409,'PUT',{revision:6,shared:true});
  await verify('GPX explicit sharing','/running/external/routes/'+gpxId,runner,200,'PUT',{revision:6,shared:true});
  await verify('GPX public endpoint protection',gpxFeed,outsider,200,'GET',undefined,d=>d.routes.length===1&&!JSON.stringify(d).includes('started_at_ms')&&d.routes[0].segments[0][0][1]>139.005&&d.routes[0].segments[0].at(-1)[1]<139.035);
  await verify('GPX bounds reject nationwide request','/running/external/routes/community?south=20&north=46&west=120&east=150',runner,400);
  await verify('GPX deletion','/running/external/routes/'+gpxId,runner,200,'DELETE',{revision:7});
  await verify('GPX deleted from public feed',gpxFeed,outsider,200,'GET',undefined,d=>d.routes.length===0);
  await verify('GPX revoke storage','/running/external/consent',runner,200,'PUT',{enabled:false,revision:8});
  await verify('GPX stale replay denied','/running/external/routes',runner,409,'POST',gpx);
  // Registration-free donors: synthetic routes only, actual Worker + D1.
  const donation={id:randomUUID(),deletion_hash:createHash('sha256').update('d'.repeat(64)).digest('hex'),source_id:'file.runkeeper',started_at_ms:gpx.started_at_ms,ended_at_ms:gpx.ended_at_ms,segments:gpx.segments,ownership_confirm:true,storage_consent:true,public_consent:true,consent_version:1};
  const capability={id:donation.id,deletion_key:'d'.repeat(64)};
  await verify('donation consent required','/route-contributions',null,400,'POST',{...donation,public_consent:false});
  await verify('donation accepted without registration','/route-contributions',null,201,'POST',donation);
  await verify('donation retry idempotent','/route-contributions',null,200,'POST',donation);
  await verify('donation pending is not public',gpxFeed,outsider,200,'GET',undefined,d=>d.routes.length===0);
  await verify('donation review requires administrator','/admin/route-contributions',runner,403);
  await verify('donation administrative list','/admin/route-contributions',admin,200,'GET',undefined,d=>d.routes.length===1&&!JSON.stringify(d).includes('deletion_hash'));
  await verify('donation publication','/admin/route-contributions/'+donation.id,admin,200,'PUT',{revision:0,decision:'publish'});
  await verify('donation public protected geometry',gpxFeed,outsider,200,'GET',undefined,d=>d.routes.length===1&&d.routes[0].origin==='contributed'&&d.routes[0].segments[0][0][1]>139.005&&!JSON.stringify(d).includes(donation.id));
  await verify('donation wrong capability rejected','/route-contributions/status',null,404,'POST',{...capability,deletion_key:'f'.repeat(64)});
  await verify('donation capability reads status','/route-contributions/status',null,200,'POST',capability,d=>d.status==='published');
  await verify('donation withdrawal','/route-contributions/withdraw',null,200,'POST',capability);
  await verify('donation withdrawn from feed',gpxFeed,outsider,200,'GET',undefined,d=>d.routes.length===0);
  await verify('donation deleted upload retry denied','/route-contributions',null,410,'POST',donation);
  await verify('donation stale approval denied','/admin/route-contributions/'+donation.id,admin,409,'PUT',{revision:1,decision:'publish'});
  const referenceInput={start:[35,139],target_m:5000,located_at_ms:Date.now(),location_consent:true};
  await verify('route proposal anonymous denied','/running/route-proposal',null,401,'POST',referenceInput);
  await verify('route proposal location consent required','/running/route-proposal',runner,400,'POST',{...referenceInput,location_consent:false});
  await verify('route proposal GPS freshness','/running/route-proposal',runner,400,'POST',{...referenceInput,located_at_ms:Date.now()-61000});
  await verify('route proposal actual Worker response','/running/route-proposal',runner,200,'POST',referenceInput,d=>d.provider==='fossgis'&&d.within_target&&d.coordinates.length===4);
  await verify('route proposal durable user cooldown','/running/route-proposal',runner,429,'POST',referenceInput);
  const geometryColumns=await db.prepare('PRAGMA table_info(route_proposal_limits)').all();
  assert.deepEqual(geometryColumns.results.map(r=>r.name),['key','user_id','next_at_ms','day_key','used']);
  const profile = { name: '[検証専用] runner', avatar_id: 'default', age: 26, territory_map_visibility: 'friends' };
  await verify('profile edit', '/users/me', runner, 200, 'PUT', profile);
  await verify('body values save', '/users/me/vitals', runner, 200, 'PUT', { height: 170, current_weight: 65, target_weight: 64, gender: 'other' });
  await verify('profile persists', '/users/me', runner, 200, 'GET', undefined, data => data.age === 26 || data.user?.age === 26);
  // Exercise the atomic claim/XP SQL on actual D1, not only the SQLite adapter.
  const completedMission = randomUUID();
  await db.prepare(`INSERT INTO user_missions
    (id,user_id,mission_date,title,description,target_type,target_count,current_count,is_completed)
    VALUES(?,?,'2000-01-01','Synthetic run','Synthetic run','running',1,1,1)`)
    .bind(completedMission, runner.userId).run();
  await verify('completed mission awards XP atomically', '/missions/claim', runner, 200, 'POST', { missionId: completedMission });
  const awarded = await db.prepare('SELECT level,xp,status_points FROM users WHERE id=?').bind(runner.userId).first();
  cases.push({ name: 'actual D1 applies level and status reward', passed: awarded.level === 2 && awarded.xp === 0 && awarded.status_points === 3 });
  await verify('completed mission replay denied', '/missions/claim', runner, 400, 'POST', { missionId: completedMission });
  const replayed = await db.prepare('SELECT level,xp,status_points FROM users WHERE id=?').bind(runner.userId).first();
  cases.push({ name: 'actual D1 never awards duplicate XP', passed: JSON.stringify(replayed) === JSON.stringify(awarded) });
  await verify('unrelated profile map denied', '/profiles/' + runner.userId + '/territory-map', outsider, 403);
  await verify('friend request', '/friends/request', runner, 200, 'POST', { target_user_id: friend.userId });
  const pending = await request('/friends/requests', friend);
  const received = pending.data?.received ?? pending.data?.incoming ?? [];
  const requestId = received[0]?.id ?? (await db.prepare("SELECT id FROM friend_requests WHERE sender_id=? AND receiver_id=? AND status='pending'").bind(runner.userId, friend.userId).first())?.id;
  if (requestId) await verify('friend accepts', '/friends/request/respond', friend, 200, 'POST', { request_id: requestId, action: 'accept' });
  await verify('friend profile map allowed', '/profiles/' + runner.userId + '/territory-map', friend);
  await verify('private map toggle', '/users/me', runner, 200, 'PUT', { ...profile, territory_map_visibility: 'private' });
  await verify('private map denies friend', '/profiles/' + runner.userId + '/territory-map', friend, 403);
  await verify('restore friend visibility', '/users/me', runner, 200, 'PUT', profile);
  const hostTeam = await verify('host team create', '/teams', runner, 200, 'POST', { name: '[検証専用] Red' });
  const blueTeam = await verify('opponent team create', '/teams', friend, 200, 'POST', { name: '[検証専用] Blue' });
  const yellowTeam = await verify('second opponent team create', '/teams', opponent, 200, 'POST', { name: '[検証専用] Yellow' });
  const teamId = value => value?.team_id ?? value?.teamId ?? value?.id ?? value?.team?.id;
  assert.ok(teamId(hostTeam) && teamId(blueTeam) && teamId(yellowTeam), 'Team creation must return IDs');
  {
    const settings=await verify('chest placement settings admin read','/admin/chest-placement',admin);
    await verify('chest placement non-admin denied','/admin/chest-placement',runner,403,'PUT',settings);
    const options=await verify('battle chest options','/teams/battle-options',runner,200,'GET',undefined,data=>data.settings.battle_count===48&&data.buffs.length>=3);
    await verify('opponent name search','/teams/opponents?q=Blue',runner,200,'GET',undefined,data=>data.teams.length===1&&data.teams[0].id===teamId(blueTeam));
    await verify('mutual friend opponent filter','/teams/opponents?friends_only=true',runner,200,'GET',undefined,data=>data.teams.some(team=>team.id===teamId(blueTeam)&&team.has_friend));
    const selected=options.buffs.find(item=>item.tier==='medium');
    const battle=await verify('battle chests invitation without map provider','/teams/battles',runner,200,'POST',{
      opponent_team_ids:[teamId(blueTeam)],starts_at:new Date(Date.now()+3600000).toISOString(),ends_at:new Date(Date.now()+7200000).toISOString(),
      map_mode:'isolated',spots_enabled:false,chests_enabled:true,chest_buff_ids:[selected.id],map_latitude:35.68,map_longitude:139.75,location_recorded_at:new Date().toISOString(),
    });
    const id=battle.battle_id;
    const catalog=await verify('battle chest pins for host','/battle-maps/'+id+'/chests',runner,200,'GET',undefined,data=>data.chests.length===48);
    await verify('battle chest private to participants','/battle-maps/'+id+'/chests',outsider,404);
    await verify('personal cannot claim battle chest','/running/sessions',runner,409,'POST',{activity_mode:'personal',chest_id:catalog.chests[0].id});
    await verify('battle chest invitation accepted','/teams/battles/'+id+'/accept',friend,200,'POST',{});
    await db.prepare("UPDATE team_battles SET starts_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute') WHERE id=?").bind(id).run();
    const run=await verify('battle chest run starts','/running/sessions',runner,201,'POST',{activity_mode:'team',battle_id:id,chest_id:catalog.chests[0].id});
    const point=catalog.chests[0],at=Date.now()-240000;
    await db.batch(Array.from({length:25},(_,index)=>{
      const angle=(index===24?0:index)*Math.PI/12;
      return db.prepare('INSERT INTO running_chest_points(session_id,sequence,latitude,longitude,captured_at) VALUES(?,?,?,?,?)')
        .bind(run.session_id,index,point.latitude+Math.sin(angle)*85/111195,point.longitude+Math.cos(angle)*85/(111195*Math.cos(point.latitude*Math.PI/180)),at+index*10000);
    }));
    const completion=await verify('battle chest cosmetic and buff atomic award','/running/sessions/'+run.session_id+'/complete',runner,200,'POST',{distance_m:650,duration_sec:240},data=>data.chest?.battle_buff?.id===selected.id);
    await verify('battle chest retry returns same reward','/running/sessions/'+run.session_id+'/complete',runner,200,'POST',{distance_m:650,duration_sec:240},data=>JSON.stringify(data.chest)===JSON.stringify(completion.chest));
    await verify('battle chest score read','/battle-maps/'+id,runner,200,'GET',undefined,data=>data.battle.chest_rules.count===48&&data.battle.participants.every(p=>p.chest_bonus_points===0));
    await verify('finish chest fixture battle','/teams/battles/'+id+'/finish',runner,200,'POST');
  }
  {
    const battle = await verify('multi-opponent invitation', '/teams/battles', runner, 200, 'POST', {
      opponent_team_ids: [teamId(blueTeam), teamId(yellowTeam)], starts_at: new Date(Date.now() + 3600000).toISOString(),
      ends_at: new Date(Date.now() + 7200000).toISOString(), map_mode: 'isolated', spots_enabled: false, territory_lifetime_hours: 5,
    });
    const battleId = battle?.battle_id ?? battle?.id ?? battle?.battle?.id;
    assert.ok(battleId, 'Battle creation must return an ID');
    {
      await verify('unrelated battle cancellation denied', '/teams/battles/' + battleId, outsider, [403,404,409], 'DELETE');
      await verify('host cancels pending battle', '/teams/battles/' + battleId, runner, 200, 'DELETE');
      await verify('host hides own battle history', '/teams/battles/' + battleId + '/history', runner, 200, 'DELETE');
      const otherHistory = await verify('other participant history retained', '/teams/battles', friend);
      const rows = otherHistory?.battles ?? [];
      cases.push({ name: 'history hiding is participant-specific', passed: rows.some(row => row.id === battleId) });
    }
  }
  {
    const token = 'synthetic-device-' + randomUUID();
    const binding = await verify('Android device registration', '/notifications/devices', friend, 200, 'POST', { token }, data => !!data.binding_id);
    await verify('Android registration replay keeps binding', '/notifications/devices', friend, 200, 'POST', { token }, data => data.binding_id === binding.binding_id);
    await verify('foreign device removal denied', '/notifications/devices/' + binding.binding_id, outsider, 404, 'DELETE');
    const battle = await verify('operations battle invitation', '/teams/battles', runner, 200, 'POST', {
      opponent_team_ids: [teamId(blueTeam)], starts_at: new Date(Date.now() + 3600000).toISOString(),
      ends_at: new Date(Date.now() + 7200000).toISOString(), map_mode: 'isolated', spots_enabled: false,
    });
    const id = battle.id ?? battle.battle_id;
    assert.ok(id, 'Operations battle creation must return an ID');
    const path = '/teams/battles/' + id;
    await verify('invited leader sees saved invitation notice', '/notifications', friend, 200, 'GET', undefined,
      data => data.notifications.some(n => n.battle_id === id && n.type === 'battle_invitation'));
    await verify('unrelated user cannot see invitation notice', '/notifications', outsider, 200, 'GET', undefined,
      data => data.notifications.every(n => n.battle_id !== id));
    await verify('opponent approves operations battle', path + '/accept', friend, 200, 'POST', {});
    await verify('scheduled early finish denied', path + '/finish', runner, 409, 'POST');
    await verify('new member joins after roster freeze', '/teams/join', admin, 200, 'POST', { team_id: teamId(blueTeam) });
    await verify('own leader sees pending late member', path + '/members', friend, 200, 'GET', undefined,
      data => data.members.some(m => m.user_id === admin.userId && m.participation_status === 'pending'));
    await verify('other leader cannot approve late member', path + '/members', runner, [403,409], 'POST', { user_id: admin.userId, decision: 'accept' });
    await verify('own leader rejects late member', path + '/members', friend, 200, 'POST', { user_id: admin.userId, decision: 'reject' });
    await verify('own leader later admits late member', path + '/members', friend, 200, 'POST', { user_id: admin.userId, decision: 'accept' });
    await verify('approved membership and server timestamp persist', path + '/members', friend, 200, 'GET', undefined,
      data => data.members.some(m => m.user_id === admin.userId && m.participation_status === 'active' && Date.parse(m.admitted_at) > 0));
    // Advance only this disposable battle's window. No GPS, runs or rewards are fabricated.
    await db.prepare("UPDATE team_battles SET starts_at=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 minute') WHERE id=?").bind(id).run();
    await verify('opponent cannot finish host battle', path + '/finish', friend, 409, 'POST');
    await verify('host early finish commits', path + '/finish', runner, 200, 'POST');
    await verify('early finish replay denied', path + '/finish', runner, 409, 'POST');
    await verify('early finish freezes summary immediately', '/teams/battles', runner, 200, 'GET', undefined,
      data => data.battles.some(b => b.id === id && b.display_status === 'completed' && b.ended_early_at === b.ends_at && b.planned_ends_at > b.ends_at && !b.can_finish));
    await verify('closed battle cannot admit members', path + '/members', friend, 403, 'POST', { user_id: admin.userId, decision: 'accept' });
    await verify('participants receive saved end notice', '/notifications', friend, 200, 'GET', undefined,
      data => data.notifications.some(n => n.battle_id === id && n.type === 'battle_ended'));
    await verify('owner removes Android binding', '/notifications/devices/' + binding.binding_id, friend, 200, 'DELETE');
  }
  for (const path of ['/admin/summary', '/admin/users', '/admin/territories', '/admin/exercises', '/admin/achievements', '/admin/notifications', '/admin/settings',
    '/admin/api-usage', '/admin/uniform-templates', '/admin/uniform-assets?kind=model', '/admin/chest-rewards']) {
    await verify('administrator read ' + path, path, admin);
  }
  await verify('suspended statistics administration', '/admin/running-places', admin, 410);
  const run = await verify('online run starts', '/running/sessions', runner, 201, 'POST', { activity_mode: 'personal' });
  if (run?.session_id) {
    await verify('foreign run heartbeat denied', '/running/sessions/' + run.session_id + '/heartbeat', outsider, [403,404,409], 'POST', {});
    await verify('own run heartbeat', '/running/sessions/' + run.session_id + '/heartbeat', runner, 200, 'POST', {});
    await verify('run cancellation', '/running/sessions/' + run.session_id, runner, 200, 'DELETE');
    await verify('cancelled run cannot heartbeat', '/running/sessions/' + run.session_id + '/heartbeat', runner, 409, 'POST', {});
    const recovered = await verify('start run for connection recovery', '/running/sessions', runner, 201, 'POST', { activity_mode: 'personal' });
    const recoveredPath = '/running/sessions/' + recovered.session_id;
    await db.prepare("UPDATE running_sessions SET last_heartbeat_at=datetime('now','-30 seconds') WHERE id=?").bind(recovered.session_id).run();
    await verify('brief interruption keeps online session recoverable', recoveredPath + '/heartbeat', runner, 200, 'POST', {});
    const metrics = { distance_m: 200, duration_sec: 120 };
    await verify('complete after reconnect', recoveredPath + '/complete', runner, 200, 'POST', metrics);
    await verify('same completion can recover a lost response', recoveredPath + '/complete', runner, 409, 'POST', metrics, data=>data.already_saved===true);
    await verify('completion retry cannot replace distance', recoveredPath + '/complete', runner, 409, 'POST', { ...metrics, distance_m: 250 });
    const territory = {
      user_id: runner.userId, latitude: 35, longitude: 139, time_period: 'morning', area_sqm: 100,
      area_polygon: JSON.stringify([[35,139],[35.0001,139],[35.0001,139.0001],[35,139.0001]]),
      activity_session_id: recovered.session_id,
    };
    await verify('territory saves after distance confirmation', '/territories', runner, 200, 'POST', territory);
    await verify('lost territory response is recoverable without a duplicate', '/territories', runner, 409, 'POST', territory, data=>data.already_saved===true);
    const claims = await db.prepare('SELECT COUNT(*) AS n FROM running_territory_claims WHERE running_session_id=?').bind(recovered.session_id).first();
    cases.push({ name: 'territory retry records exactly one claim', passed: claims.n === 1 });
    const expired = await verify('start run for expiry check', '/running/sessions', runner, 201, 'POST', { activity_mode: 'personal' });
    await db.prepare("UPDATE running_sessions SET last_heartbeat_at=datetime('now','-91 seconds') WHERE id=?").bind(expired.session_id).run();
    await verify('expired heartbeat cannot revive a session', '/running/sessions/' + expired.session_id + '/heartbeat', runner, 409, 'POST', {});
    await verify('expired run cannot save distance', '/running/sessions/' + expired.session_id + '/complete', runner, 409, 'POST', metrics);
    const starters = '/admin/starter-territories';
    await verify('ordinary users cannot manage starter territories', starters, runner, 403);
    await verify('anonymous callers cannot preview starter areas', starters+'/preview', null, 401, 'POST', {prefecture:'JP-13',count:2});
    await verify('admin can preview geographically dispersed starter areas', starters+'/preview', admin, 200, 'POST', {prefecture:'JP-13',count:2}, data=>data.outlines?.length===2);
    await verify('preview does not publish starter areas', starters, admin, 200, 'GET', undefined, data=>data.territories?.length===0);
    const roadPreview=await verify('admin previews100 larger road-aligned areas',starters+'/preview',admin,200,'POST',
      {prefecture:'JP-13',count:100,size:'medium'},data=>data.outlines?.length===100);
    const manyStarters=await verify('admin publishes100 areas in bounded SQL batches',starters,admin,201,'POST',
      {outlines:roadPreview.outlines},data=>data.territories?.length===100);
    await verify('public areas use ordinary runner presentation without operator labels','/territories?scope=all',runner,200,'GET',undefined,
      data=>data.territories.filter(t=>t.is_starter).length===100&&data.territories.filter(t=>t.is_starter).every(t=>t.user_name==='ランナー'&&t.user_id===null));
    // Cleanup only this disposable fixture's100 generated areas, not live data.
    await db.prepare(`DELETE FROM starter_territories WHERE id IN (${manyStarters.territories.map(()=>'?').join(',')})`)
      .bind(...manyStarters.territories.map(t=>t.id)).run();
    const operation=randomUUID();
    await verify('ordinary users cannot populate nationwide',starters+'/populate',runner,403,'POST',{operation_id:operation,prefecture:'JP-06'});
    await verify('population receipts require admin',starters+'/population/'+operation,runner,403);
    await verify('population input is validated',starters+'/populate',admin,400,'POST',{operation_id:'invalid',prefecture:'JP-06'});
    for(let code=1;code<=47;code++){
      const prefecture='JP-'+String(code).padStart(2,'0');
      await verify('nationwide adds20 '+prefecture,starters+'/populate',admin,200,'POST',{operation_id:operation,prefecture},data=>data.added===20&&!data.already_done);
    }
    await verify('nationwide receipts cover47 prefectures',starters+'/population/'+operation,admin,200,'GET',undefined,
      data=>data.completed.length===47&&data.completed.every(row=>row.added_count===20));
    await verify('lost-response retry does not add another20',starters+'/populate',admin,200,'POST',{operation_id:operation,prefecture:'JP-06'},data=>data.already_done&&data.added===20);
    const population=await db.prepare('SELECT COUNT(*) AS n FROM starter_territories').first();
    cases.push({name:'nationwide publishes exactly940',passed:population.n===940});
    await db.prepare('DELETE FROM starter_territories').run(); // disposable fixture only
    await verify('captured/deleted areas are not respawned on retry',starters+'/populate',admin,200,'POST',{operation_id:operation,prefecture:'JP-06'},data=>data.already_done);
    const afterReplay=await db.prepare('SELECT COUNT(*) AS n FROM starter_territories').first();
    cases.push({name:'durable receipt survives area deletion',passed:afterReplay.n===0});
    const outline = [[35.685,139.752],[35.685,139.7526],[35.6856,139.7526],[35.6856,139.752]];
    await verify('crossing starter outlines are rejected',starters,admin,400,'POST',{outlines:[[outline[0],outline[2],outline[1],outline[3]]]});
    const newStarter = await verify('manual starter area is published',starters,admin,201,'POST',{outlines:[outline]},data=>data.territories?.length===1);
    const starterId = newStarter.territories[0].id;
    await verify('starter area has ordinary player presentation in personal public map', '/territories?scope=all', runner, 200, 'GET', undefined,
      data=>data.territories.some(entry=>entry.id===starterId&&entry.is_starter&&entry.user_id===null&&entry.user_name==='ランナー'));
    await verify('starter area is absent from the owner-only view', '/territories?scope=mine', runner, 200, 'GET', undefined,
      data=>data.territories.every(entry=>entry.id!==starterId));
    const publicWorld = await request('/territories?scope=all',runner);
    const cacheTag = publicWorld.response.headers.get('etag');
    assert.ok(cacheTag);
    const unchangedWorld = await request('/territories?scope=all',null,'GET',undefined,{'If-None-Match':cacheTag});
    cases.push({name:'repeated unfiltered world supports conditional reads',passed:unchangedWorld.status===304});
    await verify('overlapping starter publication is rejected',starters,admin,409,'POST',{outlines:[outline]});
    await verify('ordinary user cannot delete a starter area',starters+'/'+starterId,runner,403,'DELETE');
    const beforeCapture = await db.prepare("SELECT area_sqm FROM starter_territories WHERE id=?").bind(starterId).first();
    const captureStarter = async (name, boundary) => {
      const activity = await verify(name+' starts an online personal run', '/running/sessions', runner, 201, 'POST', {activity_mode:'personal'});
      await verify(name+' completes normally', '/running/sessions/'+activity.session_id+'/complete', runner, 200, 'POST', metrics);
      await verify(name+' uses the standard territory claim', '/territories', runner, 200, 'POST', {
        ...territory, latitude:boundary[0][0],longitude:boundary[0][1],area_polygon:JSON.stringify(boundary),
        activity_session_id:activity.session_id,
      });
    };
    await captureStarter('partial starter capture',[outline[0],[35.685,139.7523],[35.6856,139.7523],outline[3]]);
    const afterCapture = await db.prepare("SELECT area_sqm FROM starter_territories WHERE id=?").bind(starterId).first();
    cases.push({name:'partial claim subtracts captured area',passed:afterCapture?.area_sqm>0&&afterCapture?.area_sqm<beforeCapture.area_sqm});
    await captureStarter('remaining starter capture',outline);
    const refreshedWorld = await request('/territories?scope=all',null,'GET',undefined,{'If-None-Match':cacheTag});
    cases.push({name:'cached world invalidates after a capture',passed:refreshedWorld.status===200 &&
      refreshedWorld.response.headers.get('etag')!==cacheTag && refreshedWorld.data?.territories.every(entry=>entry.id!==starterId)});
    await verify('fully captured starter area disappears from public map', '/territories?scope=all', runner, 200, 'GET', undefined,
      data=>data.territories.every(entry=>entry.id!==starterId));
    const secondOutline=outline.map(([lat,lng])=>[lat+0.015,lng+0.01]);
    const removable=await verify('admin publishes a removable starter',starters,admin,201,'POST',{outlines:[secondOutline]});
    await verify('admin deletes only the published starter',starters+'/'+removable.territories[0].id,admin,200,'DELETE');
  }
  await verify('future/stale telemetry denied', '/running/sessions/' + randomUUID() + '/telemetry', runner, 409, 'POST', {
    sequence: 0, recorded_at_ms: Date.now() - 60000, source: 'unavailable', steps: null, fix: null,
  });
  const proof = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
  const handoff = await verify('Android login handoff starts', '/auth/android/start', null, 200, 'POST', { proof_hash: createHash('sha256').update(proof).digest('hex') });
  assert.ok(handoff?.request_id, 'Android handoff must return a request ID');
  await verify('Android handoff pending', '/auth/android/' + handoff.request_id + '/exchange', null, 200, 'POST', { proof }, data => data.status === 'pending');
  await verify('Android handoff approved', '/auth/android/' + handoff.request_id + '/approve', runner, 200, 'POST', { confirmation_code: handoff.confirmation_code });
  const exchanged = await verify('Android handoff redeemed', '/auth/android/' + handoff.request_id + '/exchange', null, 200, 'POST', { proof }, data => data.status === 'signed_in' && data.session.userId === runner.userId);
  await verify('Android handoff replay denied', '/auth/android/' + handoff.request_id + '/exchange', null, 409, 'POST', { proof });
  if (exchanged?.session) await verify('temporary Android session logout', '/auth/logout', exchanged.session, 200, 'POST', {});
  await verify('logout', '/auth/logout', outsider, 200, 'POST', {});
  await verify('logged-out session denied', '/users/me', outsider, 401);
  await verify('anonymous distance rewards denied','/map-chests/distance-emblems',null,401);
  const rewardRun=randomUUID();
  await db.prepare(`INSERT INTO running_sessions(id,user_id,activity_mode,status,distance_m,duration_sec,completed_at)
    VALUES(?,?,'personal','completed',1000,600,CURRENT_TIMESTAMP)`).bind(rewardRun,runner.userId).run();
  const distanceRewards=await verify('existing eligible runner receives distance emblems','/map-chests/distance-emblems',runner,200,'GET',undefined,
    data=>data.items.length===6&&data.items[0].unlocked_at!==null&&data.total_distance_m>=1000);
  await verify('distance rewards are idempotent','/map-chests/distance-emblems',runner,200,'GET',undefined,
    data=>data.items[0].unlocked_at===distanceRewards.items[0].unlocked_at);
  const managedDistanceApi='/admin/distance-rewards';
  const distanceTitle={name:'Synthetic distance title',kind:'title',asset:null,required_distance_m:100000,revision:0};
  await verify('distance admin anonymous denied',managedDistanceApi,null,401);
  await verify('distance admin member denied',managedDistanceApi,runner,403);
  await verify('distance admin lists original six rules',managedDistanceApi,admin,200,'GET',undefined,data=>data.items.length===6);
  await verify('distance read-only reward picker requires admin',managedDistanceApi+'/assets?kind=emblem',runner,403);
  await verify('distance public reward picker works without editor approval',managedDistanceApi+'/assets?kind=emblem',
    {accessToken:admin.accessToken},200,'GET',undefined,data=>data.total===12&&data.items.every(a=>a.reward_only&&a.status==='published'));
  const distanceTitleCreated=await verify('admin adds distance title',managedDistanceApi,admin,201,'POST',distanceTitle);
  const distanceTitlePath=managedDistanceApi+'/'+distanceTitleCreated.id;
  await verify('unearned distance title denied','/map-chests/distance-title',runner,403,'PUT',{reward_id:distanceTitleCreated.id});
  await verify('admin lowers distance threshold',distanceTitlePath,admin,200,'PUT',{...distanceTitle,required_distance_m:10,revision:1});
  await verify('dynamic title granted to existing qualified runner','/map-chests/distance-rewards',runner,200,'GET',undefined,
    data=>data.items.some(r=>r.id===distanceTitleCreated.id&&r.unlocked_at&&r.kind==='title'&&r.revision===2));
  await verify('owned distance title equips','/map-chests/distance-title',runner,200,'PUT',{reward_id:distanceTitleCreated.id});
  await verify('admin changes future award content',distanceTitlePath,admin,200,'PUT',{...distanceTitle,name:'Replacement title',revision:2});
  await verify('stale distance edit denied',distanceTitlePath,admin,409,'PUT',{...distanceTitle,revision:2});
  await verify('distance award snapshot survives edit','/map-chests/distance-rewards',runner,200,'GET',undefined,
    data=>data.items.some(r=>r.id===distanceTitleCreated.id&&r.name===distanceTitle.name&&r.required_distance_m===10&&r.changed));
  await verify('admin archives distance rule',distanceTitlePath,admin,200,'DELETE',{revision:3});
  await verify('earned distance title survives removal','/map-chests/distance-rewards',runner,200,'GET',undefined,
    data=>data.equipped_title===distanceTitleCreated.id&&data.items.some(r=>r.id===distanceTitleCreated.id&&r.retired));
  await verify('unearned archived distance rule hidden','/map-chests/distance-rewards',friend,200,'GET',undefined,
    data=>data.items.every(r=>r.id!==distanceTitleCreated.id));
  for(const category of ['走行距離の勲章','宝箱の秘宝'])await verify(category+' is reward-only','/uniform-assets?kind=emblem&category='+encodeURIComponent(category),runner,200,'GET',undefined,data=>data.total===0);
  for(const code of ['corner-swallow','moon-lantern','wayfinder-owl','alley-cat','sky-griffin','lost-city-key','first-step','city-strider','wind-chaser','horizon-traveler','world-wings','endless-footprints']){
    const id='reward-'+(['first-step','city-strider','wind-chaser','horizon-traveler','world-wings','endless-footprints'].includes(code)?'distance-':'chest-')+code;
    await verify(code+' seeded color parts','/uniform-assets/'+id+'/versions/1/regions',runner,200,'GET',undefined,
      data=>data.regions.width===192&&data.regions.parts.length>=5&&data.regions.labels_base64.length===49152);
    const response=await runtime.dispatchFetch('http://foope-qa.invalid/api/uniform-assets/'+id+'/versions/1/image/full');
    const png=Buffer.from(await response.arrayBuffer());cases.push({name:code+' seeded PNG',passed:response.status===200&&png.readUInt32BE(16)===192&&png.readUInt32BE(20)===192});
  }
  // Preserve all valid defaults from the actual personal design instead of
  // trusting an incomplete payload when checking the new reward reference.
  const uniformState=await request('/uniforms/me',runner);
  const currentDesign=uniformState.data.uniforms.personal.design;
  assert.equal(currentDesign.version,2,'Reward fixture must use the studio renderer');
  {
    const earnedDesign={...currentDesign,emblem:distanceRewards.items[0].asset,part_colors:{emblem:{'part-1':'#34BB88','part-5':'#132540'}}};
    await verify('owned distance emblem palette persists','/uniforms/personal',runner,200,'PUT',{design:earnedDesign,revision:uniformState.data.uniforms.personal.revision});
    await verify('saved reward palette round trip','/uniforms/me',runner,200,'GET',undefined,data=>data.uniforms.personal.design.part_colors.emblem['part-1']==='#34BB88');
  }
  const result = { result: cases.every(item => item.passed) ? 'passed' : 'failed', checks: cases.length,
    runtime: 'real workerd/D1/KV; isolated synthetic data; external providers disabled', cases };
  await writeFile(join(evidenceDir, 'api-runtime-results.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ result: result.result, checks: result.checks, failures: cases.filter(item => !item.passed).map(item => item.name) }));
  if (process.argv.includes('--serve')) {
    // Fixture credentials never go to logs, Git or an external service.
    await writeFile(join(evidenceDir, 'browser-fixtures.json'), JSON.stringify({ accounts: Object.fromEntries(Object.entries(accounts).map(([key, value]) =>
      [key, { loginId: value.loginId, password: value.password, userId: value.userId }])) }), { mode: 0o600 });
    console.log('Synthetic QA API listening at http://127.0.0.1:8790 (not local application D1 or production).');
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else if (!cases.every(item => item.passed)) process.exitCode = 1;
} finally { await runtime.dispose(); }
