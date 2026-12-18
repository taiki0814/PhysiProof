import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import renderer from '../packages/frontend/src/lib/uniformStudio/renderer.js';

const ink = '#182438';
const path = d => '<path d="' + d + '"/>';
const strokes = (d, width = 6) => '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round"/>';
const tiled = (width, height, motif, region = 'M84 77H516V557H84Z') =>
  '<defs><pattern id="tile" width="' + width + '" height="' + height + '" patternUnits="userSpaceOnUse">' + motif +
  '</pattern></defs><path d="' + region + '" fill="url(#tile)"/>';
const dots = (x, y, r) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>';

const patterns = [
  ['paper-crane','折り鶴の稜線',path('M84 428 216 204 264 294 383 157 516 201 460 225 386 210 250 390 219 306 126 476Z')],
  ['wave-fan','扇の青海波',tiled(76,39,strokes('M0 37a38 38 0 0 1 76 0M10 37a28 28 0 0 1 56 0M21 37a17 17 0 0 1 34 0',3))],
  ['bamboo','竹節ピンライン',tiled(58,96,strokes('M23 2v38m0 13v40M15 44h16m-8 25 13-9M23 25 9 13',5))],
  ['stone-garden','石庭の弧',tiled(145,90,strokes('M0 76C22 18 95 10 145 67M0 88q63-85 145-11M55 57q27-26 63-11',4),'M84 204H516V557H84Z')],
  ['river-steps','川筋の段違い',path('M84 190h96v37h89v50h95v59h152v47H342v-59h-95v-50h-89v-37H84Z')+strokes('M84 257h65v38h83v47h100v61h184',5)],
  ['cloud-crest','雲の横流れ',path('M84 227q62-59 131 0t135 0q79-60 166-1v33q-91-48-162 5t-149-3q-58-38-121 4Z')],
  ['night-signals','夜の信号灯',tiled(78,69,dots(12,14,5)+dots(47,40,3)+path('M11 46h19v4H11Z'),'M84 342 516 180V557H84Z')],
  ['crossing-court','交差するタッチライン',strokes('M84 212h432M84 393h432M301 77v480M154 393a147 147 0 0 1 294 0',12)],
  ['needle-rib','ニードルリブ',tiled(36,82,strokes('M9 0v48M9 62v18M26 6v12M26 26v53',3))],
  ['coast-strike','海岸の片袖ライン',path('M84 77h189l-61 76v77l-51 55v272H84Z')+strokes('m277 97-53 70v69l-45 55v266',8)],
  ['summit-bars','山岳の横帯',path('M84 306 197 257 255 283 361 202 516 281v105l-155-78-106 77-58-29-113 50Z')],
  ['rainbow-slice','弧を重ねたたすき',path('M84 96c118 153 210 169 432 232v66q-232-52-432-239Z')+strokes('M84 170c131 149 285 212 432 250',7)],
  ['twin-columns','双柱パネル',path('M148 77h48v480h-62Zm255 0h52l14 480h-66Z')+strokes('M211 77v480m174-480v480',5)],
  ['terrace-bricks','斜行レンガ編み',tiled(78,38,strokes('M1 1h76v16H1Zm39 19h37v16H40ZM1 20h36v16H1Z',2),'M84 251 516 111V557H84Z')],
  ['glow-trident','裾から伸びる三本槍',path('M118 557 161 259 185 557Zm121 0 61-451 60 451Zm175 0 29-298 39 298Z')],
  ['atelier-check','崩しグリッド',tiled(96,96,path('M0 0h44v44H0Zm52 52h44v44H52Z')+strokes('m2 50 45 44m5-92 43 44',4))],
  ['fracture-angle','割れ石の角度',path('M84 77h205l-87 87 75 70-113 72-80-53Zm432 480H316l72-80-58-38 118-99 68 39Z')],
  ['reed-flare','裾の葦の穂',Array.from({length:9},(_,i)=>path('M'+(87+i*51)+' 557q20-150 29-'+(148+i%4*37)+'l-8 '+(148+i%4*37)+'Z')).join('')],
  ['dome-collar','ドーム襟フレーム',path('M84 77h432v104l-77 32q-139-91-278 0l-77-32Z')+strokes('M162 227q138-91 276 0',8)],
  ['flag-shards','観客席の旗',tiled(132,104,path('M10 84 29 22 85 47 34 62Z')+path('M73 92 92 50l32 12-35 9Z'),'M84 333 516 248V557H84Z')],
  ['offset-hoops','ずらし太ボーダー',path('M84 165h216v34h216v48H300v-34H84Zm0 165h216v34h216v48H300v-34H84Zm0 165h216v34h216v28H84Z')],
  ['switchback-sash','折返したすき',path('M84 109 313 278l203-109v53L310 335 84 173Zm0 77 223 168 209-116v9L307 365 84 198Z')],
  ['pixel-ripple','ピクセルのさざ波',tiled(101,88,path('M13 11h15v15H13Zm25 13h11v11H38Zm27 18h20v20H65Zm26 22h7v7h-7Z'),'M84 411q170-168 432-36v182H84Z')],
  ['eclipse-rings','日食の軌道',strokes('M94 481a209 209 0 0 1 418 0M111 481a192 192 0 0 1 384 0M139 481a164 164 0 0 1 328 0M166 481a137 137 0 0 1 274 0',7)],
  ['laurel-lanes','月桂樹のレーン',tiled(144,76,path('M18 12q34-3 40 24-31 2-40-24Zm42 29q38-25 63-9-9 32-60 23Z')+strokes('M20 67 123 13',3))],
  ['tessera','タイルの欠片',tiled(86,106,path('M0 0h44l-15 36H0Zm50 0h36v44l-43-5Zm-6 47 42 7v52H50l-21-34ZM0 45l20 4 21 57H0Z'))],
  ['highwater','海抜のライン',strokes('M84 307q130-41 210 0t222 0M84 345q129-41 210 0t222 0M84 389q129-41 210 0t222 0M84 431q129-41 210 0t222 0M84 476q129-41 210 0t222 0',8)],
  ['pressing-grid','プレッシングの矢印',tiled(94,103,strokes('M28 80 48 43l20 37M28 51l20-37 20 37',6))],
  ['broken-pinstripes','裂け目のピンストライプ',tiled(46,114,strokes('M8 0v73m0 12v29M37 0v17m0 18v63',5),'M84 77H516V557H84Z')],
  ['gate-cross','門柱クロス',path('M169 77h47v154h300v46H216v280h-47V277H84v-46h85Z')],
  ['spindle','紡錘のジャカード',tiled(69,110,strokes('M34 6 61 55 34 104 8 55Z M34 31 48 55 34 79 20 55Z',3))],
  ['wing-sleeves','両翼の袖切替',path('M84 77h187L180 230l-96 74Zm432 0H329l91 153 96 74Z')+strokes('m239 115-73 124-82 86m277-210 73 124 82 86',6)],
];

const formerPatterns = [
  ['velocity','スピードエッジ'],['tidal','タイダルウェーブ'],['horizon','サンセット'],
  ['contour','等高線'],['pinstripe','ピンストライプ'],['pixel','ピクセルラッシュ'],
].map(([id,name])=>[id,name,renderer.renderPatternArtwork(id,ink)]);

const marks = [
  ['heron','水辺のサギ','M25 67q12-13 29-12l-7-17q-5-21 9-18l15 8-14 1-1 6 17 28-15-3-9 19-3-17Z'],
  ['kite','凧と弧','M50 18 78 47 50 77 22 47Zm0 11L33 47l17 16 17-16Z'],
  ['fir','冬のモミ','M50 17 67 44H61l13 20H57v14H43V64H26l13-20h-6Z'],
  ['comet-trail','星の尾','m66 16 7 17 18 5-14 12 1 17-15-9-16 8 4-18-13-13 18-3ZM18 65l24-11-7 16-17 8Zm7 14 21-11-6 10-15 9Z'],
  ['relay-flame','リレーの灯','M53 18q14 15 12 27 7-1 12-10 8 25-9 41-20 14-39-2-15-12 5-38-3 17 7 19-3-21 12-37Zm0 42q-14 10-3 16 13 0 3-16Z'],
  ['harbor','港の標識','M43 19h14v9h-4v9h19v8H53v24q16-1 22-14l8 6q-13 20-33 20T17 61l8-6q6 13 22 14V45H28v-8h19v-9h-4Z'],
  ['lantern','夜のランタン','M43 18h14v10l15 11v30L59 82H41L28 69V39l15-11Zm0 20-7 7v21l7 7Zm14 35 7-7V45l-7-7Z'],
  ['fox','丘のキツネ','M20 25 46 39h8l26-14-4 29-26 25-26-25Zm13 22 7 10 6-6Zm34 0-13 4 6 6Z'],
  ['bridge','石橋','M17 70V55h10q1-25 23-25t23 25h10v15H67V55a17 17 0 0 0-34 0v15Zm28-49h10v7H45Z'],
  ['ginkgo','イチョウ','M49 53Q20 55 19 31q4-10 17-4l12 12-4-18q6-7 12 0l-3 18 12-12q12-5 16 5-2 22-29 22l-1 24-7 1Z'],
  ['ridge','双峰と雪線','M16 72 41 30l11 19 11-29 22 52H74L63 45l-7 18H45l-6-13-13 22Z'],
  ['compass-rose','港の方位花','M50 15l9 27 27 8-27 9-9 27-9-27-27-9 27-8Zm0 25-10 10 10 10 10-10Z'],
];
const badgeFrames = [
  ['shield','盾', 'M13 18Q50 8 87 18v32q0 25-37 43Q13 75 13 50Z'],
  ['ring','環','M50 10a40 40 0 1 1 0 80 40 40 0 0 1 0-80Z'],
];
const emblems = marks.flatMap(([id,name,motif],index)=>badgeFrames.map(([frame,label,outline],variant)=>{
  const palette=['#88e5da','#ffc477','#ff9bc3','#a8b9ff','#e2ed91','#ffd8a5'];
  const color=palette[(index+variant*3)%palette.length];
  return [id+'-'+frame,name+'・'+label,
    '<path d="'+outline+'" fill="'+(variant?'#293851':'#162438')+'" stroke="'+color+'" stroke-width="4"/><g fill="'+color+'" fill-rule="evenodd">'+path(motif)+'</g>'];
}));

const kitNames = [
  'CRANE CIRCUIT','PACIFIC WAVE','BAMBOO CITY','STONE GARDEN','RIVER STEPS','CLOUD LINE',
  'NIGHT SIGNAL','TOUCHLINE GRID','NEEDLE CLUB','COAST STRIKE','SUMMIT STRIPE','CURVED SASH',
  'TWIN COLUMN','TERRACE BRICK','TRIDENT RISE','CHECK WORKS','FRACTURE FIELD','REED FLARE',
  'DOME CLUB','FLAG TERRACE','SHIFTED HOOPS','SWITCHBACK XI','PIXEL CURRENT','ECLIPSE ARC',
  'LAUREL LANES','TESSERA CITY','HIGH WATER','PRESSING ARROW','BROKEN PIN','CROSS GATE','SPINDLE KNIT','WING SLEEVE',
];
const palettes = [
  ['#14274a','#55c9ff','#f7e9cf'],['#112f35','#6bdec2','#e6fff7'],['#762e36','#ffe5a9','#fff8ec'],['#ece4d3','#23364b','#19283c'],
  ['#422b65','#e6a4ff','#fff3ff'],['#172030','#f5ba38','#fff6d9'],['#dcf0ed','#116361','#103632'],['#223e69','#fd6e56','#fff4df'],
  ['#263832','#b3dd64','#f5fff1'],['#721c39','#f7b9ce','#fff5f5'],['#173448','#88d3cd','#effbff'],['#e8eafa','#303f89','#272b51'],
  ['#16191e','#e76b43','#ffeac8'],['#504620','#f0dd91','#fff9e6'],['#382941','#ffd9aa','#fff0e0'],['#236064','#abdedb','#eefcff'],
];
const quoted = v => "'" + String(v).replaceAll("'", "''") + "'";
const row = values => '('+values.map(quoted).join(', ')+')';
const assets=[], versions=[], images={}, templates=[];
const patternRef = id => ({id:'studio-field-pattern-'+id,revision:1});

async function addAsset(kind, code, name, art, category, order) {
  if (!art) throw Error('Missing artwork: '+code);
  const id='studio-field-'+kind+'-'+code;
  const tag='uniform-field-v1/'+kind+'/'+code;
  const bounds=kind==='pattern'?'84 77 432 480':'0 0 100 100';
  const width=kind==='pattern'?288:128, height=kind==='pattern'?320:128;
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+bounds+'" width="'+width+'" height="'+height+'" fill="'+ink+'" color="'+ink+'">'+art+'</svg>';
  const image=sharp(Buffer.from(svg)).ensureAlpha();
  const png={compressionLevel:9,adaptiveFiltering:true};
  images[tag+'/full']=(await image.clone().png(png).toBuffer()).toString('base64');
  images[tag+'/thumbnail']=(await image.clone().resize({width:108,height:120,fit:'inside'}).png(png).toBuffer()).toString('base64');
  const description=category+'の'+(kind==='pattern'?'色を変更できる柄。':'ユニフォーム用エンブレム。');
  const metadata={id,kind,name,category,description,status:'published',sort_order:order,revision:1,builtin:false,width,height,
    color_mode:kind==='pattern'?'tint':'original',placement:'all',scale:100,model_definition:null,
    image_path:'/api/uniform-assets/'+id+'/versions/1/image/full',
    thumbnail_path:'/api/uniform-assets/'+id+'/versions/1/image/thumbnail',drawing_available:false};
  assets.push(row([id,kind,name,category,description,'published',order,1]));
  versions.push(row([id,1,JSON.stringify(metadata),tag+'/full',tag+'/thumbnail']));
}
for (const [i,[id,name,art]] of patterns.entries()) await addAsset('pattern',id,name,art,'サッカー新作',300+i);
for (const [i,[id,name,art]] of formerPatterns.entries()) await addAsset('pattern',id,name,art,'foope コレクション',130+i);
for (const [i,[id,name,art]] of emblems.entries()) await addAsset('emblem',id,name,art,'オリジナル',300+i);

for (const [index,[id,patternName]] of patterns.entries()) {
  const [body,accent,detail]=palettes[index%palettes.length];
  const model=['classic','raglan','sport'][index%3];
  const badge=emblems[(index*5)%emblems.length][0];
  const design={version:2,model:{id:'builtin-model-'+model,revision:1},front_pattern:patternRef(id),
    back_pattern:index%4===0?patternRef(id):'none',fabric:['knit','mesh','pique'][index%3],
    emblem:index%3===0?'none':{id:'studio-field-emblem-'+badge,revision:1},emblem_position:'left',
    colors:{body,accent,detail,text:detail},jersey_name:'',number:'',name_font:'athletic',number_font:'athletic',
    name_position:'high',number_position:'middle',name_size:18,number_size:116};
  templates.push(row(['studio-field-kit-'+id,kitNames[index],'サッカーユニフォーム',patternName+'を使った完成品。','published',600+index,JSON.stringify(design)]));
}
if (new Set([...assets,...versions,...templates]).size!==assets.length+versions.length+templates.length) throw Error('Duplicate catalog row');
const references = [
  ['blue-origami','青の折り紙','日本代表の青と幾何学柄','paper-crane','#12358b','#61b7ed','#edf7ff'],
  ['red-sash','白地と赤のたすき','南米の赤いたすき','switchback-sash','#f6f1e9','#cc253d','#341921'],
  ['sky-vertical','空色と白の縦縞','アルゼンチンの空色と白','twin-columns','#f2f9fa','#5dbde9','#12314c'],
  ['gold-green','黄と緑の袖切替','ブラジルの黄と緑','wing-sleeves','#f8df3d','#14814b','#163652'],
  ['black-blue','黒地に青の縦帯','イタリアの青黒ストライプ','twin-columns','#131820','#397be5','#f1f7ff'],
  ['red-black','深紅と黒のピンライン','イタリアの赤黒ストライプ','broken-pinstripes','#92283d','#171e2b','#fff1ee'],
  ['red-white-hoops','赤と白の段違いボーダー','英国のクラブの横帯','offset-hoops','#f4f1e9','#bb2245','#263149'],
  ['green-white','緑のクラシック・ボーダー','スコットランドの緑と白の横帯','offset-hoops','#f4f4e9','#28744f','#204434'],
  ['orange-facet','オレンジと角形パネル','オランダのオレンジと幾何学柄','fracture-angle','#f27b32','#a43318','#391d21'],
  ['purple-wave','紫と波の身頃','日本のクラブの紫','highwater','#3e2580','#af86ec','#f2e9ff'],
  ['red-black-shoulder','赤と黒の肩切替','日本のクラブの赤黒','dome-collar','#bd2536','#24202e','#fff5ed'],
  ['navy-tricolor','ネイビーと赤白の胸元','フランスの紺とトリコロール','switchback-sash','#192b55','#e74a5e','#f8f5ef'],
];
for (const [i,[code,name,inspiration,pattern,body,accent,detail]] of references.entries()) {
  const design={version:2,model:{id:'builtin-model-classic',revision:1},front_pattern:patternRef(pattern),back_pattern:'none',
    fabric:'mesh',emblem:'none',emblem_position:'left',colors:{body,accent,detail,text:detail},
    jersey_name:'',number:'',name_font:'athletic',number_font:'athletic',name_position:'high',number_position:'middle',
    name_size:18,number_size:116};
  templates.push(row(['studio-field-kit-'+code,name,'サッカー着想',inspiration+'に着想を得たオリジナルデザイン。','published',580+i,JSON.stringify(design)]));
}

// Keep catalog growth independent of the Worker bundle.
const imageInserts = [];
let imageRows = [];
let imageBytes = 0;
const flushImages = () => {
  if (!imageRows.length) return;
  imageInserts.push('INSERT OR IGNORE INTO uniform_field_images (image_key,png_base64) VALUES\n'+imageRows.join(',\n')+';');
  imageRows = [];
  imageBytes = 0;
};
for (const [key,png] of Object.entries(images)) {
  const line = row([key,png]);
  if (line.length > 80_000) throw Error('Image exceeds migration statement budget: '+key);
  if (imageBytes+line.length > 80_000) flushImages();
  imageRows.push(line);
  imageBytes += line.length + 2;
}
flushImages();
await writeFile(new URL('../packages/backend/migrations/0062_studio_field_catalog.sql',import.meta.url),
  '-- Add published field collection entries while preserving saved versions.\n'+
  'CREATE TABLE uniform_field_images (image_key TEXT PRIMARY KEY, png_base64 TEXT NOT NULL);\n\n'+
  'INSERT OR IGNORE INTO uniform_assets (id,kind,name,category,description,status,sort_order,revision) VALUES\n'+assets.join(',\n')+';\n\n'+
  'INSERT OR IGNORE INTO uniform_asset_versions (asset_id,revision,metadata_json,image_key,thumbnail_key) VALUES\n'+versions.join(',\n')+';\n\n'+
  'INSERT OR IGNORE INTO uniform_templates (id,name,category,description,status,sort_order,design_json) VALUES\n'+templates.join(',\n')+';\n\n'+
  imageInserts.join('\n\n')+'\n');
console.log({newPatterns:patterns.length,formerPatterns:formerPatterns.length,emblems:emblems.length,templates:templates.length});
