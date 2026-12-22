import sharp from 'sharp';
import {mkdir,writeFile} from 'node:fs/promises';
import {rewardArt,renderRewardEmblem,rewardPartColors,rewardPartNames} from './reward-emblem-art.mjs';

const root=new URL('../',import.meta.url),folder=new URL('assets/reward-emblems/',root);
await mkdir(folder,{recursive:true});await mkdir(new URL('output/reward-emblems/',root),{recursive:true});
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const insert=(table,columns,values)=>`INSERT OR IGNORE INTO ${table} (${columns}) VALUES (${values.map(q).join(',')});`;
const sql=[`-- Twelve original reward-only emblems with immutable semantic recoloring maps.
CREATE TABLE IF NOT EXISTS uniform_field_sources(source_key TEXT PRIMARY KEY,source_json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS distance_emblem_unlocks(
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reward_id TEXT NOT NULL,asset_id TEXT NOT NULL,asset_revision INTEGER NOT NULL,
  unlocked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,reward_id),
  FOREIGN KEY(asset_id,asset_revision) REFERENCES uniform_asset_versions(asset_id,revision)
);
CREATE INDEX IF NOT EXISTS idx_distance_emblem_asset ON distance_emblem_unlocks(user_id,asset_id,asset_revision);`];
const manifest=[],tiles=[];
for(let i=0;i<rewardArt.length;i++){
  const [code,name,milestone]=rewardArt[i],distance=typeof milestone==='number';
  const id=`reward-${distance?'distance':'chest'}-${code}`,base=`uniform-field-v1/rewards/${id}/1`;
  const category=distance?'走行距離の勲章':'宝箱の秘宝',description=distance?`foopeの累計走行${milestone/1000}kmで獲得。部位ごとに色を変更できます。`:`${{small:'小',medium:'中',large:'大'}[milestone]}の宝箱から獲得。部位ごとに色を変更できます。`;
  const svg=renderRewardEmblem(i),png=await sharp(Buffer.from(svg)).ensureAlpha().png({compressionLevel:9}).toBuffer();
  const thumb=await sharp(png).resize(108,108).png({compressionLevel:9}).toBuffer();
  const {data:mask}=await sharp(Buffer.from(renderRewardEmblem(i,true))).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const codes=[[224,32,32],[32,224,32],[32,32,224],[224,224,32],[224,32,224],[32,224,224]],labels=Buffer.alloc(192*192),used=new Set();
  for(let p=0;p<labels.length;p++){
    if(mask[p*4+3]<12)continue;
    let best=Infinity,index=0;
    codes.forEach((color,k)=>{const d=color.reduce((s,v,j)=>s+(v-mask[p*4+j])**2,0);if(d<best){best=d;index=k;}});
    labels[p]=index+1;used.add(index);
  }
  const parts=rewardPartColors(i).map((color,k)=>({id:`part-${k+1}`,name:rewardPartNames[k],color})).filter((_,k)=>used.has(k));
  const regions={version:1,width:192,height:192,parts,labels_base64:labels.toString('base64')};
  const source=JSON.stringify({format:'uniform-studio-asset-source',version:1,color_regions:regions});
  const {labels_base64,...summary}=regions;
  const metadata={id,kind:'emblem',name,category,description,status:'published',sort_order:10000+i,revision:1,builtin:false,
    reward_only:true,width:192,height:192,color_mode:'original',placement:'all',scale:100,model_definition:null,drawing_available:false,color_regions:summary,
    image_path:`/api/uniform-assets/${id}/versions/1/image/full`,thumbnail_path:`/api/uniform-assets/${id}/versions/1/image/thumbnail`};
  sql.push(insert('uniform_field_images','image_key,png_base64',[base+'/full',png.toString('base64')]),insert('uniform_field_images','image_key,png_base64',[base+'/thumbnail',thumb.toString('base64')]),
    insert('uniform_field_sources','source_key,source_json',[base+'/source',source]),
    insert('uniform_assets','id,kind,name,category,description,status,sort_order,revision,reward_only',[id,'emblem',name,category,description,'published',10000+i,1,1]),
    insert('uniform_asset_versions','asset_id,revision,metadata_json,image_key,thumbnail_key,source_key',[id,1,JSON.stringify(metadata),base+'/full',base+'/thumbnail',base+'/source']));
  if(!distance){
    // Stable UUIDs are required by the existing managed chest reward schema.
    const rewardId=`f00e2026-1222-4000-8000-${String(i+1).padStart(12,'0')}`;
    sql.push(insert('chest_reward_catalog','id,name,kind,tier,asset_id,asset_revision',[rewardId,name,'emblem',milestone,id,1]));
  }
  await writeFile(new URL(code+'.svg',folder),svg+'\n');
  await writeFile(new URL(`output/reward-emblems/${code}.png`,root),png);
  manifest.push({id,name,...(distance?{required_distance_m:milestone}:{tier:milestone}),parts});
  const tile=await sharp({create:{width:280,height:260,channels:4,background:'#142233'}}).composite([
    {input:await sharp(png).resize(176,176).toBuffer(),left:52,top:12},
    {input:Buffer.from(`<svg width="280" height="64"><text x="140" y="20" text-anchor="middle" fill="#F3E7D4" font-family="sans-serif" font-size="15">${code}</text><text x="140" y="45" text-anchor="middle" fill="#92BBC4" font-family="sans-serif" font-size="13">${distance?`${milestone/1000} km`:`CHEST / ${milestone}`}</text></svg>`),left:0,top:193},
  ]).png().toBuffer();tiles.push({input:tile,left:(i%4)*280,top:Math.floor(i/4)*260});
}
if(sql.some(s=>Buffer.byteLength(s)>95_000))throw Error('D1 statement exceeds safe byte budget');
await writeFile(new URL('packages/backend/migrations/0075_reward_emblems.sql',root),sql.join('\n\n')+'\n');
await writeFile(new URL('assets/reward-emblems/catalog.json',root),JSON.stringify(manifest,null,2)+'\n');
await sharp({create:{width:1120,height:780,channels:4,background:'#142233'}}).composite(tiles).png().toFile(new URL('output/reward-emblems/collection.png',root).pathname.replace(/^\/([A-Z]:)/,'$1'));
console.log(JSON.stringify({emblems:manifest.length,parts:manifest.map(x=>[x.id,x.parts.length]),migration:'0075_reward_emblems.sql'}));
