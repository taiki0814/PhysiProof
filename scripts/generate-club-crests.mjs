import {writeFile} from 'node:fs/promises';
import sharp from 'sharp';

const themes = [
  ['heron','水辺のサギ','潮の飛翔','TIDELINE',['#092838','#32b4b1','#f6dc9b'],
    'M21 65Q36 47 51 49L58 36Q62 28 72 31L86 34 72 37Q65 37 64 45L64 53 77 65 66 63 58 74 58 64 50 62 37 69 39 62Z',
    'M25 60Q43 52 52 57M48 62 41 67M58 55 64 58M62 37 67 35'],
  ['kite','凧と弧','風待ちの凧','UPDRAFT',['#22273f','#5969bb','#f6c983'],
    'M54 25 76 46 55 69 50 62 31 47Z M54 31 39 46 54 52 68 45Z',
    'M55 63q19 2 10 10t1 11M54 32v31M38 46l30-1'],
  ['fir','冬のモミ','北嶺の樹冠','NORTHWOOD',['#112925','#357b64','#e8d491'],
    'M51 23 69 45H62L75 58H66l13 13H55v8h-9v-8H24l13-13h-7l13-13h-8Z',
    'M51 30 45 44l6-3 8 5M51 51l-9 9 10-4 12 7M50 64v10'],
  ['comet-trail','星の尾','彗星軌道','APHELION',['#221734','#824486','#f8bb90'],
    'M65 24 71 37 86 39 75 49 78 64 65 57 51 64 53 49 42 39 58 37Z M19 66l31-11-10 13-21 6Zm8 12 23-11-6 10-17 7Z',
    'M65 31v21m-9-9h18M21 63l24-9M20 76l15-6'],
  ['relay-flame','リレーの灯','灯火の継承','EMBER RELAY',['#3c1525','#ad3d38','#ffd18a'],
    'M56 24q12 10 10 22 5-3 8-8 13 20-1 34-16 12-32 1-15-13-6-30 2 9 9 11-1-13 12-30Z M54 53q-13 15-3 20 10 1 10-9Z',
    'M38 60q-2 9 8 14M62 35q5 9 1 15'],
  ['harbor','港の標識','星を読む港','BREAKWATER',['#132941','#427caa','#f3dcaa'],
    'M50 26a7 7 0 1 1 0 14v8h16v6H53v17q13-1 20-11l7 6Q69 81 50 81T20 66l7-6q7 10 20 11V54H34v-6h13v-8a7 7 0 0 1 3-14Z',
    'M49 31a2 2 0 1 1 0 4M25 72q10 10 24 5m26-5q-10 10-24 5'],
  ['lantern','夜のランタン','夜明けの灯籠','LAMPGLOW',['#351e34','#b15d68','#ffd884'],
    'M42 30h16l8 8h8v6h-6v22l-8 9H40l-8-9V44h-6v-6h8Zm1 15-4 6v13l4 6Zm14 25 4-6V51l-4-6Z',
    'M44 31q0-8 6-8t6 8M47 44v27m6-27v27M33 80h34'],
  ['fox','丘のキツネ','薄暮のキツネ','DUSK FOX',['#382420','#b26039','#f5d9a2'],
    'M22 29 43 41h14l21-12-4 29-24 21-24-21Zm12 19 8 11 8-5Zm32 0-16 6 8 5Z',
    'm28 36 14 12m30-12L58 48M44 66l6 5 6-5M34 59l8 7m24-7-8 7'],
  ['bridge','石橋','水門の石橋','STONE GATE',['#223138','#6a8d96','#f6d9a1'],
    'M18 71V58h9q3-22 23-22t23 22h9v13H67V59q-2-14-17-14T33 59v12Z M21 31h58v6H21Z',
    'M22 51h8m40 0h8M38 40v-4m24 4v-4M23 77q10-5 19 0t16 0q10-5 19 0'],
  ['ginkgo','イチョウ','黄金の葉脈','GOLD LEAF',['#263529','#80824a','#ffe09a'],
    'M47 57Q26 56 21 39q-4-12 8-11l14 13-6-17 12 8 3 9 10-14 10 1q13 7 1 21-8 9-20 8l-2 21-6 1Z',
    'M26 36l22 19m-14-9L48 56m1-18 1 17m17-15L52 55'],
  ['ridge','双峰と雪線','氷河稜線','GLACIER XI',['#172a48','#436bb1','#f1e0b9'],
    'M20 69 39 37l11 15 12-26 20 43H66L61 56l-7 14H41l-5-10-6 9Z',
    'm37 47 6 6 4-3m11-8 5-5 5 12M23 76h54'],
  ['compass-rose','港の方位花','羅針盤の花','TRUE NORTH',['#15353b','#38887e','#f9dbab'],
    'M50 23l7 20 21 7-21 8-7 21-8-21-20-8 20-7Zm0 17-10 10 10 10 10-10Z',
    'M35 35l10 10m20-10L55 45m-20 20 10-10m20 10L55 55'],
];
const frames = [
  {id:'shield', outline:'M9 15 25 8H75L91 15v35Q90 78 50 96 10 78 9 50Z'},
  {id:'ring',outline:'M50 5a45 45 0 1 1 0 90 45 45 0 0 1 0-90Z'},
  {id:'pennant',outline:'M11 10H89v54L50 94 11 64Z',name:'ペナント'},
  {id:'diamond',outline:'M50 3 94 38 86 68 50 96 14 68 6 38Z',name:'ダイヤ'},
  {id:'arch',outline:'M10 39Q11 9 50 5q39 4 40 34v32L50 95 10 71Z',name:'アーチ'},
];
const star='M0-3 1-1 3-1 1.6.6 2 3 0 1.7-2 3-1.6.6-3-1-1-1Z';
function badge(theme, frame, scheme, alternate) {
  const [,,,,palette,motif,detail]=theme;
  const [dark,mid,light]=palette;
  const field=alternate ? [mid,dark,dark][scheme] : dark;
  const ribbon=alternate ? [dark,mid,light][scheme] : mid;
  const ribbonInk=alternate&&scheme===2?dark:'#fff6df';
  const fieldArt=[
    '<path d="M0 76 100 18v18L0 94Zm0-22 100-58v8L0 62Z"/>',
    '<path d="M15 0h13v100H15Zm57 0h13v100H72ZM40 0h20v100H40Z"/>',
    '<path d="M0 44 50 20l50 24v12L50 34 0 56Zm0 17 50-24 50 24v6L50 43 0 67Z"/>',
  ][scheme];
  const leaves = Array.from({length:5},(_,i)=>{
    const x=16+i*.7,y=33+i*7;
    return '<path d="M'+x+' '+y+'q-7-5-5-11 6 3 5 11Zm0 0q1-6 6-8 2 6-6 8Z"/>';
  }).join('');
  const crown=[42,50,58].map((x,i)=>'<path d="'+star+'" transform="translate('+x+' '+(i===1?15:18)+')"/>').join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="160" height="160">'+
    '<defs><path id="f" d="'+frame.outline+'"/><clipPath id="c"><path d="'+frame.outline+'"/></clipPath>'+
    '<linearGradient id="ink" x2="0" y2="1"><stop stop-color="#fff4d4"/><stop offset="1" stop-color="'+light+'"/></linearGradient></defs>'+
    '<use href="#f" fill="'+field+'" stroke="#0d1625" stroke-width="5"/>'+
    '<g clip-path="url(#c)" fill="'+(alternate&&scheme===0?light:mid)+'" opacity=".55">'+fieldArt+'</g>'+
    '<path d="'+frame.outline+'" transform="translate(5 5) scale(.9)" fill="none" stroke="'+light+'" stroke-opacity=".62" stroke-width="1"/>'+
    '<use href="#f" fill="none" stroke="'+light+'" stroke-width="2.6"/>'+
    '<g fill="'+light+'" opacity=".86">'+leaves+'<g transform="translate(100 0) scale(-1 1)">'+leaves+'</g>'+crown+'</g>'+
    '<g transform="translate(8 5) scale(.84)"><path d="'+motif+'" fill="url(#ink)" fill-rule="evenodd" stroke="'+dark+'" stroke-width="1.5" stroke-linejoin="round"/>'+
    '<path d="'+detail+'" fill="none" stroke="'+mid+'" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></g>'+
    '<path d="M9 69h82l-4 6 4 7H9l4-7Z" fill="'+dark+'" stroke="'+light+'" stroke-width=".7"/>'+
    '<path d="M20 69h60v13H20Z" fill="'+ribbon+'" stroke="'+light+'" stroke-width="1"/>'+
    '<text x="50" y="77.7" text-anchor="middle" fill="'+ribbonInk+'" font-family="sans-serif" font-size="4.6" font-weight="bold" letter-spacing=".56">'+theme[3]+'</text>'+
    '<path d="'+star+'" transform="translate(50 88) scale(.65)" fill="'+light+'"/></svg>';
}

const entries=[];
for (const [i,theme] of themes.entries()){
  for (const [j,frame] of frames.entries()){
    const redesign=j<2;
    const code=theme[0]+'-'+frame.id;
    entries.push({
      id:redesign?'studio-field-emblem-'+code:'club-crest-'+code,
      name:redesign?theme[1]+'・'+(j===0?'盾':'環'):theme[2]+'・'+frame.name,
      category:redesign?'オリジナル':'クラブ紋章',
      order:redesign?300+i*2+j:360+i*3+j-2,
      revision:redesign?2:1,
      art:badge(theme,frame,redesign?(i+j)%3:(i+j-2)%3,!redesign),
    });
  }
}
const q=v=>"'"+String(v).replaceAll("'","''")+"'";
const row=v=>'('+v.map(q).join(', ')+')';
const groups=(prefix,rows)=>{
  const statements=[];
  let chunk=[],len=prefix.length;
  for(const r of rows){
    if(r.length+prefix.length>65_000)throw Error('Row exceeds SQL statement budget');
    if(len+r.length+2>65_000){statements.push(prefix+chunk.join(',\n')+';');chunk=[];len=prefix.length;}
    chunk.push(r);len+=r.length+2;
  }
  if(chunk.length)statements.push(prefix+chunk.join(',\n')+';');
  return statements.join('\n\n');
};
const assets=[], versions=[], images=[], revisions=[];
for(const e of entries){
  const {id,name,category,order,revision}=e;
  const root='uniform-field-v1/crests/'+id+'/'+revision;
  const full=root+'/full', thumb=root+'/thumbnail';
  const png=sharp(Buffer.from(e.art)).ensureAlpha();
  const opts={compressionLevel:9,adaptiveFiltering:true};
  images.push(row([full,(await png.clone().png(opts).toBuffer()).toString('base64')]));
  images.push(row([thumb,(await png.clone().resize(108,108).png(opts).toBuffer()).toString('base64')]));
  const description='図柄と盾章に、配色・飾り枠・リボンを重ねたオリジナル紋章。';
  const metadata={id,kind:'emblem',name,category,description,status:'published',sort_order:order,revision,builtin:false,width:160,height:160,
    color_mode:'original',placement:'all',scale:100,model_definition:null,drawing_available:false,
    image_path:'/api/uniform-assets/'+id+'/versions/'+revision+'/image/full',
    thumbnail_path:'/api/uniform-assets/'+id+'/versions/'+revision+'/image/thumbnail'};
  if(revision===1)assets.push(row([id,name,category,description,order]));
  else revisions.push(q(id));
  versions.push(revision===1?row([id,revision,JSON.stringify(metadata),full,thumb]):
    'SELECT '+[id,revision,JSON.stringify(metadata),full,thumb].map(q).join(', ')+' WHERE EXISTS(SELECT 1 FROM uniform_assets WHERE id='+q(id)+" AND status='published' AND revision=1)");
}
const additions=versions.filter(v=>v.startsWith('('));
const updates=versions.filter(v=>!v.startsWith('('));
const prefix='INSERT OR IGNORE INTO uniform_asset_versions(asset_id,revision,metadata_json,image_key,thumbnail_key) ';
const sql=[
  '-- New and revised club crests. Existing version 1 images and player designs are retained.',
  groups('INSERT OR IGNORE INTO uniform_field_images(image_key,png_base64) VALUES\n',images),
  groups("INSERT OR IGNORE INTO uniform_assets(id,kind,name,category,description,status,sort_order,revision) SELECT column1,'emblem',column2,column3,column4,'published',column5,1 FROM (VALUES\n",assets).replace(/;$/,');'),
  groups(prefix+'VALUES\n',additions),
  ...updates.map(r=>prefix+r+';'),
  "UPDATE uniform_assets SET revision=2,updated_at=CURRENT_TIMESTAMP WHERE revision=1 AND status='published' AND id IN ("+revisions.join(',')+");",
  "UPDATE uniform_templates SET design_json=json_set(design_json,'$.emblem.revision',2),revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id GLOB 'studio-field-kit-*' AND revision=1 AND json_extract(design_json,'$.emblem.revision')=1 AND json_extract(design_json,'$.emblem.id') IN (SELECT id FROM uniform_assets WHERE revision=2 AND id IN ("+revisions.join(',')+"));",
];
await writeFile(new URL('../packages/backend/migrations/0063_club_crests.sql',import.meta.url),sql.join('\n\n')+'\n');
console.log({redesigned:revisions.length,added:assets.length,images:images.length});
