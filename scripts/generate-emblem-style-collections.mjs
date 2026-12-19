import sharp from 'sharp';
import {writeFile} from 'node:fs/promises';

// Original silhouettes in a common 64 × 64 artwork area. Each mark supports
// a readable solid silhouette before linework is drawn on top.
const football = [
  ['harbour-town','港湾アスレティック','HARBOR','#12314b','#2a8dac','#f6df9a','M8 37h48l-9 12H17Zm12-3 12-19v19Zm15-18 13 18H35Z','M10 53q6-4 12 0t12 0 12 0 10 0'],
  ['iron-city','鉄橋ユナイテッド','IRON CITY','#381e23','#ad4348','#ffd98c','M8 47V29h8v5h5q2-15 11-15t11 15h5v-5h8v18H44V36q-2-9-12-9t-12 9v11Z','M11 50h42M25 34h14'],
  ['hillside-rovers','丘陵ローヴァーズ','ROVERS','#1f392a','#568956','#f4d799','M5 45 21 24l10 12L42 15l17 30-13-4-12 8-12-8Z','m17 30 4 3 4-3m12-6 5 3 4-3M14 52h36'],
  ['orchard-sport','果樹園スポルティング','ORCHARD','#402445','#a64f71','#ffe0a6','M19 27q8-6 13 0 5-6 13 0 14 8 2 23-7 8-15 4-8 4-15-4-12-15 2-23Zm16-4q-1-11 13-12-1 9-13 12Z','M29 30q4-6 3-12M21 36q-2 5 1 9'],
  ['lighthouse','岬の灯台FC','BEACON','#213754','#5c91ad','#ffd38b','M25 23h14l5 27H20Zm-2-9h18v9H23Zm-5 40h28v5H18Z','M27 18h10m-21-3L7 11m9 9H5m43-5 9-4m-9 9h11M29 33h6v10h-6Z'],
  ['windmill','風車アスレティック','WINDMILL','#5b2620','#aa4c34','#ffdf9b','M28 29 12 13l7-5 13 19L49 11l5 7-19 15 17 17-7 5-14-18-17 16-5-8 19-14ZM28 37h8l8 19H20Z','M32 29a4 4 0 1 1-1 8 4 4 0 0 1 1-8Z'],
  ['bell-tower','鐘楼シティ','BELL TOWER','#322c4a','#685a9a','#f4d6a7','M21 23 32 12 43 23v6h-4v23h8v5H17v-5h8V29h-4Z','M29 31a3 3 0 0 1 6 0v8h-6Zm-1 14h8M24 24h16'],
  ['olive-grove','オリーブ・アスレティック','OLIVE XI','#313b24','#71823f','#f2dda1','M22 45Q10 29 14 17q15 6 14 19Q27 12 36 12q7 8-1 23 9-15 21-17-1 16-16 27L29 54Z','m18 26 14 18m16-15-13 15M34 19l-2 20'],
  ['white-stag','白鹿クラブ','WHITE STAG','#28233a','#856077','#ffe8a6','M25 30 32 25l7 5 7-5-2 11-6 10 2 9H24l2-9-6-10-2-11Z','M26 31Q12 24 12 12m12 15-4-13m18 17q14-7 14-19m-12 15 4-13m-15 28h6'],
  ['amber-gate','琥珀の門FC','AMBER GATE','#443129','#a57949','#fff0ba','M8 52V24h10v-6h6v8h16v-8h6v6h10v28H43V38q-11-11-22 0v14Z','M10 31h11m22 0h11M10 42h9m26 0h9M25 30h14'],
  ['tidal-wheel','潮車スポーツ','TIDAL WHEEL','#1e3e45','#388c85','#f6d494','M32 13a19 19 0 1 1 0 38 19 19 0 0 1 0-38Zm0 7a12 12 0 1 0 0 24 12 12 0 0 0 0-24Z','M32 9v46M9 32h46M16 16l32 32m0-32L16 48'],
  ['riverside','川岸スタジアム','RIVERSIDE','#2a354c','#596e9d','#efd3a7','M7 32 21 23h22l14 9v12L43 55H21L7 44Zm10 4v6l7 6h16l7-6v-6l-7-6H24Z','M24 39h16m-8-7v14M13 22l4-5m34 5-4-5'],
];
const academy = [
  ['silver-griffin','銀翼獅子の寮章','#28283f','#7b6dbf','#e5ddfa','M9 43 19 17l15 19 13-17 10 20-17 2-8 15-12-7Z','M15 28l13 12m23-12-14 12m-9 6 4 5 4-5'],
  ['moon-owl','月梟の寮章','#1c2846','#635da8','#f3dfa4','M17 25 13 13l12 8 7-2 7 2 12-8-4 12q9 19-15 32-24-13-15-32Z','M23 31a4 4 0 1 0 .1 0m18 0a4 4 0 1 0 .1 0m-14 13 5-5 5 5'],
  ['moth-veil','星繭の寮章','#352a44','#b272a4','#fbdcb8','M32 32Q24 14 9 15q-4 16 12 21-13 4-11 14 15 6 22-9 7 15 22 9 2-10-11-14 16-5 12-21-15-1-23 17Z','M32 21v29m-3-23-8-9m14 9 8-9M16 28l10 7m22-7-10 7'],
  ['thorn-drake','棘冠竜の寮章','#233638','#489084','#e4efaf','M10 47q8-18 20-10 12 6 16-5L35 23l5-4 8 3 6-9 2 16-2 14q-9 20-31 10Z','m18 44 7-2 5 5 9-1m3-22 7 2m-4 11 8-4'],
  ['ink-raven','墨烏の寮章','#262339','#656283','#eed29f','M12 52 24 31q-3-12 8-17l15 6 7 7-16-2-1 8 10 18-15-4-9 8Z','M19 44q7-10 16-6m-2-18 5 1M21 52l5-9'],
  ['frost-hare','霜兎の寮章','#273c55','#6fb1bd','#ebfbf6','M19 42q-3-11 8-15-9-18-3-20 7-1 10 18 2-17 9-16 7 1-2 20 12 7 5 19-7 12-23 6Z','M27 40h1m12 0h1m-9 7 3 3 3-3m-15-1-8 2m32-2 8 2'],
  ['library-key','真鍮鍵の寮章','#3e2b39','#9a6667','#ffe0a0','M21 13a11 11 0 1 1 0 22 11 11 0 0 1 0-22Zm0 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm7 13 22 21 7-7 4 4-7 7-4 4-27-25Z','M33 16h12m-6-6v12M12 45h9m-4-4v8'],
  ['glass-rose','硝子薔薇の寮章','#402039','#955375','#ffd9bb','M32 14q9-8 15 1 10 0 9 11 7 9-1 16-2 11-13 8-10 8-20 0-11 3-13-8-8-7-1-16-1-11 9-11 6-9 15-1Z','M32 19 45 29l-4 16H23l-4-16Zm0 0v29M19 29l22 16m4-16L23 45'],
  ['hourglass','時砂の寮章','#3d2b2d','#a47655','#ffe6a4','M15 11h34v6h-4q0 8-9 15 9 7 9 15h4v6H15v-6h4q0-8 9-15-9-7-9-15h-4Z','M23 18h18m-16 3 7 8 7-8m-15 24 8-10 8 10Z'],
  ['astral-orbit','星見塔の寮章','#201f49','#7769c3','#ffe8a9','M32 12l5 13 14 1-10 10 4 14-13-8-13 8 4-14-10-10 14-1Z','M8 36q10 17 32 15 15-2 16-10M8 28q1-12 18-17m13 0q11 4 15 13'],
  ['sun-salamander','火蜥蜴の寮章','#4b2627','#bb5a47','#ffe7a3','M7 42q13-13 22-5 7 6 11 1l-4-10 16-4 8 7-14 4 3 6-7 8-13 2-9-8-10 4Z','M25 36l-8-12m24 20 9 8M47 29h5M33 16v-7m-9 11-5-6m23 6 5-6'],
  ['mercury-lily','水銀百合の寮章','#183437','#579c99','#edf3bb','M32 11q10 8 5 20 14-12 21-5-2 13-19 17l-3 11h-8l-3-11Q8 39 6 26q7-7 21 5-5-12 5-20Z','M32 17v31m-16-16 13 8m19-8-13 8'],
];
const squads = [
  ['cross-echo','交差反響班','EX-03','#122135','#55e1e5','M12 14h10l10 12 10-12h10L38 32l14 18H42L32 38 22 50H12l14-18Z','M13 32h38'],
  ['hex-observe','六角観測班','HX-19','#22213a','#bba4ff','M32 9 51 20v23L32 55 13 43V20Zm0 8-12 7v15l12 7 12-7V24Z','M28 32h8m-4-4v8'],
  ['split-vector','分岐機動班','SV-04','#122a31','#77e7a8','M10 48 28 15h8l18 33H44L32 25 20 48Z M27 43h10l4 8H23Z','M32 10v7'],
  ['zero-range','零距離班','ZR-07','#292233','#fd867e','M14 16h12v8h-7v7h-8Zm36 0 3 15h-8v-7h-7v-8Zm3 32-15 3v-8h7v-7h8ZM11 36h8v7h7v8l-12-3Z','M32 24v16m-8-8h16'],
  ['blade-lattice','格子刃班','BL-15','#18253d','#9bbaff','M15 15h12L49 49H37Zm22 0h12L27 49H15Z','M13 32h38m-21-8 4 16'],
  ['delta-mesh','デルタ中継班','DM-08','#1d2c29','#daee8f','M32 12 51 46H13Zm0 13-8 14h16Z M10 48h44v6H10Z','M9 21h8m30 0h8'],
  ['pulse-watch','パルス監視班','PW-11','#243047','#86d7fd','M10 30h12l5-12 9 25 5-13h13v6h-9l-9 22-9-25-2 3H10Z','M14 13h12m12 0h12'],
  ['ring-command','環状指令班','RC-12','#312849','#eac0ff','M32 11a21 21 0 1 1 0 42 21 21 0 0 1 0-42Zm0 9a12 12 0 1 0 0 24 12 12 0 0 0 0-24Z','M32 23v18m-9-9h18'],
  ['flare-scout','閃光偵察班','FS-24','#3b2725','#ffb675','M31 10h12L35 27h16L25 55l4-20H14Z','M7 19h10m-7 26h8m31-29h8'],
  ['orbit-fork','軌道分岐班','OF-09','#1c3043','#88e9e8','M13 45 27 31V13h10v18l14 14-7 7-12-13-12 13Z','M10 24h11m22 0h11m-22 23v9'],
  ['silent-spire','静塔防衛班','SS-10','#2a3342','#e2e8ee','M13 49V29h11L32 11l8 18h11v20H38V34H26v15Z','M17 55h30m-15-6v6'],
  ['twin-mirage','双影遊撃班','TM-26','#302441','#ef9cd0','M12 18h15l9 14-9 14H12l11-14Zm25 0h15L41 32l11 14H37l-9-14Z','M9 12h17m12 40h17'],
];
const shell = (art)=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="160" height="160">'+art+'</svg>';
const path=(d,color,extra='')=>'<path d="'+d+'" fill="'+color+'" '+extra+'/>';
const line=(d,color,w)=>path(d,'none','stroke="'+color+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"');
const text=(s,y,c,size)=>'<text x="50" y="'+y+'" text-anchor="middle" fill="'+c+'" font-family="sans-serif" font-weight="bold" font-size="'+size+'" letter-spacing=".7">'+s+'</text>';
const circle=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
const footballFrames=['M50 4a46 46 0 1 1 0 92 46 46 0 0 1 0-92Z','M10 12 24 6h52l14 6v40Q88 78 50 96 12 78 10 52Z','M9 18 50 5 91 18v51L50 96 9 69Z','M14 14Q50 2 86 14l8 34-8 32-36 14-36-14-8-32Z'];
function makeFootball(e,i){
  const [,,label,base,team,cream,d,detail]=e, frame=footballFrames[i%4];
  return shell('<defs><clipPath id="shape">'+path(frame,base)+'</clipPath></defs>'+path(frame,base,'stroke="'+cream+'" stroke-width="3"')+
    '<g clip-path="url(#shape)">'+path(i%2?'M0 13h100v18H0Zm0 46h100v12H0Z':'M12 0h14v100H12ZM74 0h14v100H74Z',team)+
    line(i%2?'M0 34h100m-100 22h100':'M29 0v100m42-100v100',cream,1)+' </g>'+
    circle(50,46,29,base)+'<circle cx="50" cy="46" r="27" fill="none" stroke="'+cream+'" stroke-width="1.4"/>'+
    '<g transform="translate(25 21) scale(.78)">'+path(d,cream,'fill-rule="evenodd"')+line(detail,team,2.4)+'</g>'+
    path('M10 70h80l-4 7 4 8H10l4-8Z',cream,'stroke="'+base+'" stroke-width="1.4"')+text(label,80,base,6)+
    circle(50,12,2,cream)+circle(42,14,1,cream)+circle(58,14,1,cream));
}
const sigil='M0-4 1-1 4 0 1 1 0 4-1 1-4 0-1-1Z';
function makeAcademy(e,i){
  const [,,ink,medium,gold,d,detail]=e;
  const frame=['M50 5 83 15 91 35 88 65 50 94 12 65 9 35 17 15Z','M50 4Q80 7 87 25L91 60Q74 86 50 96 26 86 9 60l4-35Q20 7 50 4Z','M50 3 77 13 91 38 77 77 50 96 23 77 9 38 23 13Z'][i%3];
  const sparks=[[17,26],[82,26],[15,62],[85,62],[50,12],[50,86]].map(([x,y])=>path(sigil,gold,'transform="translate('+x+' '+y+')"')).join('');
  return shell('<defs><radialGradient id="ink"><stop stop-color="'+medium+'"/><stop offset="1" stop-color="'+ink+'"/></radialGradient></defs>'+
    path(frame,'url(#ink)','stroke="'+gold+'" stroke-width="2.2"')+
    '<g transform="translate(5 5) scale(.9)">'+line(frame,gold,1)+'</g>'+
    '<circle cx="50" cy="49" r="33" fill="none" stroke="'+gold+'" stroke-width="1" stroke-dasharray="2 2.5"/>'+
    line('M21 49h58M50 20v58M29 28l42 42m0-42L29 70',gold,.55)+sparks+
    circle(50,49,26,ink)+'<g transform="translate(25 24) scale(.78)">'+path(d,gold,'fill-rule="evenodd"')+line(detail,medium,2)+'</g>'+
    line('M22 75q28 10 56 0M26 79q24 10 48 0',gold,1));
}
const squadFrames=['M9 30 30 9h40l21 21v40L70 91H30L9 70Z','M8 13h56l28 27v47H36L8 60Z','M22 9h56l13 13v56L78 91H22L9 78V22Z'];
function makeSquad(e,i){
  const [,,code,base,signal,d,detail]=e;
  const frame=squadFrames[i%3];
  return shell(path(frame,base,'stroke="'+signal+'" stroke-width="2.4"')+
    line('M17 30v-8l7-6h17m18 0h17l7 7v7M17 69v8l7 7h15m22 0h15l7-7v-8',signal,1.2)+
    line('M13 43h13m-13 5h9m-9 5h13m48-10h13m-9 5h9m-13 5h13M29 69h42',signal,1.3)+
    '<g transform="translate(19 13) scale(.97)">'+path(d,signal,'fill-rule="evenodd"')+line(detail,'#f3f8fb',1.2)+'</g>'+text(code,79,'#f3f8fb',7.4));
}

const collections=[
  [football,'heritage','フットボール伝統',makeFootball],
  [academy,'academy','魔法学院',makeAcademy],
  [squads,'squad','近未来部隊',makeSquad],
];
const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
const row=v=>'('+v.map(quote).join(', ')+')';
const assets=[],versions=[],images=[];
for(const [designs,prefix,category,render] of collections){
  for(const [i,design] of designs.entries()){
    const [code,name]=design,id='style-crest-'+prefix+'-'+code;
    const base='uniform-field-v1/crests/'+id+'/1';
    const full=base+'/full',thumb=base+'/thumbnail';
    const png=sharp(Buffer.from(render(design,i))).ensureAlpha();
    const opts={compressionLevel:9,adaptiveFiltering:true};
    images.push(row([full,(await png.clone().png(opts).toBuffer()).toString('base64')]),
      row([thumb,(await png.clone().resize(108,108).png(opts).toBuffer()).toString('base64')]));
    const order=400+assets.length, description=category+'コレクションのオリジナル章。';
    const metadata={id,kind:'emblem',name,category,description,status:'published',sort_order:order,revision:1,builtin:false,width:160,height:160,
      color_mode:'original',placement:'all',scale:100,model_definition:null,drawing_available:false,
      image_path:'/api/uniform-assets/'+id+'/versions/1/image/full',thumbnail_path:'/api/uniform-assets/'+id+'/versions/1/image/thumbnail'};
    assets.push(row([id,'emblem',name,category,description,'published',order,1]));
    versions.push(row([id,1,JSON.stringify(metadata),full,thumb]));
  }
}
function insert(table,columns,rows){
  const prefix='INSERT OR IGNORE INTO '+table+' ('+columns+') VALUES\n';
  const statements=[];
  let chunk=[],length=prefix.length;
  for(const value of rows){
    if(value.length+prefix.length>60_000)throw Error('Artwork exceeds SQL statement budget');
    if(length+value.length+2>60_000){statements.push(prefix+chunk.join(',\n')+';');chunk=[];length=prefix.length;}
    chunk.push(value);length+=value.length+2;
  }
  if(chunk.length)statements.push(prefix+chunk.join(',\n')+';');
  return statements.join('\n\n');
}
await writeFile(new URL('../packages/backend/migrations/0064_emblem_style_collections.sql',import.meta.url),[
  '-- Add original football, magic academy and science-fiction unit emblems.',
  insert('uniform_field_images','image_key,png_base64',images),
  insert('uniform_assets','id,kind,name,category,description,status,sort_order,revision',assets),
  insert('uniform_asset_versions','asset_id,revision,metadata_json,image_key,thumbnail_key',versions),
].join('\n\n')+'\n');
console.log({collections:collections.map(([items,,name])=>[name,items.length]),images:images.length});
