/**
 * Real workerd/D1/KV (or --r2 legacy fallback) persistence verification.
 * No Cloudflare credentials, real account, real database or remote storage.
 * Run from the repository root: node scripts/verify-uniform-storage.mjs
 */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {build} from 'esbuild';
import {Miniflare,Log,LogLevel} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';

const root=resolve(import.meta.dirname,'..');
const state=await mkdtemp(join(tmpdir(),'physiproof-uniform-storage-'));
const provider=process.argv.includes('--r2')?'r2':'kv';
const output=await build({absWorkingDir:root,entryPoints:['packages/backend/src/index.ts'],bundle:true,format:'esm',platform:'browser',write:false});
const options={modules:true,script:output.outputFiles[0].text,compatibilityDate:'2024-04-03',host:'127.0.0.1',port:0,
  d1Databases:{DB:'uniform-storage-verification'},d1Persist:join(state,'d1'),
  ...(provider==='kv'?{kvNamespaces:{UNIFORM_ASSETS_KV:'uniform-storage-verification'},kvPersist:join(state,'kv')}:
    {r2Buckets:{UNIFORM_ASSETS:'uniform-storage-verification'},r2Persist:join(state,'r2')}),
  log:new Log(LogLevel.ERROR),outboundService:()=>new Response('External requests are disabled in this fixture',{status:503})};
let runtime=new Miniflare(options);
let checks=0;
const check=(condition,message)=>{assert.ok(condition,message);checks++;};
const fixtureId=randomUUID(),loginId='uniform-fixture-'+randomUUID(),password=randomUUID();
let adminToken,accessToken;
const request=async(path,{method='GET',body,proof=true,identity=true}={})=>{
  const headers={'Content-Type':'application/json'};
  if(identity)headers.Authorization='Bearer '+accessToken;
  if(proof)headers['X-Uniform-Admin-Token']=adminToken;
  return runtime.dispatchFetch('http://uniform-fixture.invalid/api'+path,{method,headers,body:body?JSON.stringify(body):undefined});
};
function crc(bytes){let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;}return(n^0xffffffff)>>>0;}
function chunk(type,data){const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(type,4);b.set(data,8);b.writeUInt32BE(crc(b.subarray(4,-4)),b.length-4);return b;}
function makePng(){
  const width=32,height=32,head=Buffer.alloc(13),pixels=Buffer.alloc((width*4+1)*height);
  head.writeUInt32BE(width);head.writeUInt32BE(height,4);head[8]=8;head[9]=6;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const p=y*(width*4+1)+1+x*4;pixels[p]=x%16<8?240:30;pixels[p+1]=140;pixels[p+2]=90;pixels[p+3]=255;}
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
const png=makePng(),dataUrl='data:image/png;base64,'+png.toString('base64');
const drawing_source={format:'uniform-studio-drawing',version:1,document:{kind:'pattern',template:'pattern-body',name:'Synthetic persistence check',width:244,height:480,layers:[]}};
const color_regions={version:1,width:32,height:32,parts:[{id:'part-1',name:'Left',color:'#f08c5a'},{id:'part-2',name:'Right',color:'#f08c5a'}],
  labels_base64:Buffer.from(Array.from({length:1024},(_,i)=>i%32<16?1:2)).toString('base64')};
const payload={kind:'pattern',name:'Synthetic persistence check',category:'Verification',description:'Temporary local fixture only',
  status:'draft',sort_order:0,revision:0,png_data_url:dataUrl,thumbnail_data_url:dataUrl,color_mode:'original',placement:'body',scale:100,drawing_source,color_regions};
try{
  await runtime.ready;
  console.log(JSON.stringify({stage:'runtime-ready',provider}));
  const db=await runtime.getD1Database('DB');
  const migrations=join(root,'packages/backend/migrations');
  // Use Wrangler's D1 splitter to keep multiline triggers intact. Execute
  // each migration on real D1 without probing partial SQL in node:sqlite.
  for(const name of (await readdir(migrations)).filter(n=>/^\d{4}.*\.sql$/.test(n)).sort()){
    try {
      const statements=unstable_splitSqlQuery(await readFile(join(migrations,name),'utf8'));
      check(statements.length>0,'Empty migration: '+name);
      await db.batch(statements.map(sql=>db.prepare(sql)));
    }catch(error){
      throw new Error('D1 migration failed: '+name,{cause:error});
    }
  }
  console.log(JSON.stringify({stage:'migrations-applied',provider}));
  await db.prepare('INSERT INTO users(id,login_id,password_hash,name,role) VALUES(?,?,?,?,?)').bind(fixtureId,loginId,password,'Synthetic administrator','admin').run();
  let response=await request('/auth/login',{method:'POST',body:{loginId,password},proof:false,identity:false});
  check(response.status===200,'Fixture login should succeed');
  const login=await response.json();adminToken=login.uniformAdminToken;accessToken=login.accessToken;
  check(typeof adminToken==='string'&&adminToken.length===64,'Password login should issue administrator proof');
  check((await request('/admin/uniform-assets?kind=pattern',{proof:false})).status===403,'An admin UID alone must not authorize storage');
  const catalog=await(await request('/admin/uniform-assets?kind=pattern')).json();
  const dimensions=async response=>{
    const bytes=new DataView(await response.arrayBuffer());
    return response.ok&&response.headers.get('content-type')==='image/png'&&bytes.byteLength>24&&
      bytes.getUint32(0)===0x89504e47 ? [bytes.getUint32(16),bytes.getUint32(20)].join('x') : '';
  };
  for(const [category,total] of [['foope コレクション',22],['サッカー',32],['サッカー新作',32]]) {
    const assetIds=new Set();
    for(let page=1;page<=Math.ceil(total/24);page++) {
      const query='?kind=pattern&category='+encodeURIComponent(category)+'&limit=24&page='+page;
      const collection=await(await request('/admin/uniform-assets'+query)).json();
      check(collection.total===total&&collection.items.every(item=>
        item.kind==='pattern'&&item.status==='published'&&item.color_mode==='tint'&&item.revision===1),
      category+' administrator listing contains published, recolorable patterns');
      const selectable=await(await request('/uniform-assets'+query,{proof:false})).json();
      check(JSON.stringify(selectable.items)===JSON.stringify(collection.items),category+' is selectable without administrator proof');
      for(const asset of collection.items) {
        assetIds.add(asset.id);
        const full=await request(asset.image_path.slice(4),{proof:false,identity:false});
        const thumbnail=await request(asset.thumbnail_path.slice(4),{proof:false,identity:false});
        const field=asset.id.startsWith('studio-field-pattern-');
        check(await dimensions(full)===(field?'288x320':'864x960')&&
          await dimensions(thumbnail)===(field?'108x120':'216x240'),asset.name+' exposes both PNG sizes');
      }
    }
    check(assetIds.size===total,category+' contains every distinct asset across pages');
  }
  for(const [category,count,revision,idPrefix] of [['オリジナル',24,2,'studio-field-emblem-'],['クラブ紋章',36,1,'club-crest-'],
    ['フットボール伝統',12,1,'style-crest-heritage-'],['魔法学院',12,1,'style-crest-academy-'],['近未来部隊',12,1,'style-crest-squad-'],
    ['和の印章',8,1,'style-crest-seal-'],['モータースポーツ',8,1,'style-crest-race-'],
    ['アウトドアワッペン',8,1,'style-crest-trail-'],['クラブスタンダード',12,1,'style-crest-match-'],
    ['サッカー・クラブ章',8,1,'style-crest-pitch-'],['魔法学院・寮章',8,1,'style-crest-guild-'],['近未来・部隊章',8,1,'style-crest-unit-'],['野生の紋章',16,1,'style-crest-wild-'],['蒼牙の獣章',32,1,'style-crest-frost-']]){
  const seen=new Set();
  for(let page=1;page<=Math.ceil(count/24);page++){
      const emblemsQuery='?kind=emblem&category='+encodeURIComponent(category)+'&limit=24&page='+page;
      const emblems=await(await request('/admin/uniform-assets'+emblemsQuery)).json();
      const memberEmblems=await(await request('/uniform-assets'+emblemsQuery,{proof:false})).json();
      check(emblems.total===count&&emblems.items.every(item=>
        item.id.startsWith(idPrefix)&&item.kind==='emblem'&&item.status==='published'&&item.color_mode==='original'&&item.revision===revision),
        'The administrator listing contains the published '+category+' emblems');
      check(JSON.stringify(memberEmblems.items)===JSON.stringify(emblems.items),'Original emblems are selectable without administrator proof');
      for(const emblem of emblems.items){
        seen.add(emblem.id);
        const full=await request(emblem.image_path.slice(4),{proof:false,identity:false});
        const thumbnail=await request(emblem.thumbnail_path.slice(4),{proof:false,identity:false});
        check(await dimensions(full)==='160x160'&&await dimensions(thumbnail)==='108x108',emblem.name+' exposes both PNG sizes');
      }
    }
    check(seen.size===count,category+' contains every distinct emblem');
  }
  const retired=await(await request('/uniform-assets?kind=emblem&category='+encodeURIComponent('レトロアーケード'),{proof:false})).json();
  check(retired.total===0&&retired.items.length===0&&!retired.categories.includes('レトロアーケード'),'Retired arcade emblems must not appear in the player catalogue');
  check(await dimensions(await request('/uniform-assets/style-crest-pixel-spacecraft/versions/1/image/full',{proof:false,identity:false}))==='160x160','Saved arcade uniforms keep their original image');
  check(catalog.storage_ready===true&&catalog.storage.provider===provider,'Runtime must have an actual '+provider+' binding');
  response=await request('/admin/uniform-assets',{method:'POST',body:payload});
  const body=await response.json();
  check(response.status===201,'PNG upload failed: '+(body.error||response.status));
  const asset=body.asset;
  check(asset.revision===1&&asset.width===32,'PNG dimensions and version should be saved');
  check(asset.color_regions.parts.length===2&&!('labels_base64' in asset.color_regions),'Catalog should expose part names, not masks');
  check((await request('/uniform-assets/'+asset.id+'/versions/1/regions',{proof:false})).status===404,'Draft maps require administrator proof');
  check(JSON.stringify((await(await request('/uniform-assets/'+asset.id+'/versions/1/regions')).json()).regions)===JSON.stringify(color_regions),'Indexed part map should persist with drawing source');
  check((await request('/uniform-assets/'+asset.id+'/versions/1/image/full',{proof:false,identity:false})).status===404,'Draft must not be publicly readable');
  response=await request('/admin/uniform-assets/'+asset.id+'/image/1/full');
  check(response.status===200,'Administrator should read the stored draft: '+(response.status===200?'OK':await response.clone().text()));
  check(Buffer.from(await response.arrayBuffer()).equals(png),provider+' should return exact PNG bytes');
  response=await request('/admin/uniform-assets/'+asset.id+'/source/1');
  check(JSON.stringify(await response.json())===JSON.stringify(drawing_source),provider+' should retain editable source');

  // Restart the runtime against the same on-disk storage, not a memory mock.
  await runtime.dispose();runtime=new Miniflare(options);await runtime.ready;
  console.log(JSON.stringify({stage:'runtime-restarted',provider}));
  response=await request('/admin/uniform-assets/'+asset.id+'/image/1/full');
  check(response.status===200&&Buffer.from(await response.arrayBuffer()).equals(png),'PNG and administrator session must survive restart');
  check(JSON.stringify((await(await request('/uniform-assets/'+asset.id+'/versions/1/regions')).json()).regions)===JSON.stringify(color_regions),'Part map must survive process restart');
  response=await request('/admin/uniform-assets/'+asset.id,{method:'PUT',body:{...payload,status:'published',revision:1}});
  check(response.status===200,'Publishing should append a version');
  response=await request('/uniform-assets/'+asset.id+'/versions/2/image/full',{proof:false,identity:false});
  check(response.status===200&&response.headers.get('Content-Type')==='image/png','Published version should be an image');
  check(Buffer.from(await response.arrayBuffer()).equals(png),'Published image should retain its bytes');
  const regionsResponse=await(await request('/uniform-assets/'+asset.id+'/versions/2/regions',{proof:false})).json();
  check(JSON.stringify(regionsResponse.regions)===JSON.stringify(color_regions)&&!('drawing' in regionsResponse),'Published part map must not expose private drawing source');
  response=await request('/admin/uniform-assets/'+asset.id,{method:'PUT',body:{...payload,status:'published',revision:1}});
  check(response.status===409,'Stale updates must conflict');
  check((await request('/admin/uniform-assets/'+asset.id+'/hide',{method:'POST'})).status===200,'Hiding should succeed');
  check((await request('/uniform-assets/'+asset.id+'/versions/2/image/full',{proof:false,identity:false})).status===200,'Hiding must not break previously published versions');
  check((await request('/uniform-assets/'+asset.id+'/versions/1/image/full',{proof:false,identity:false})).status===404,'Publishing must not expose the old draft');
  console.log(JSON.stringify({result:'passed',checks,runtime:'workerd with on-disk D1/'+provider,storage:state,externalRequests:false}));
}finally{await runtime.dispose();}
