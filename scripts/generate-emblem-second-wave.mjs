import {writeEmblemCollectionMigration} from './emblem-collection-writer.mjs';

const svg=art=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="160" height="160">'+art+'</svg>';
const path=(d,fill,attrs='')=>'<path d="'+d+'" fill="'+fill+'" '+attrs+'/>';
const line=(d,ink,w,attrs='')=>path(d,'none','stroke="'+ink+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" '+attrs);
const rect=(x,y,w,h,fill,attrs='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'" '+attrs+'/>';
const circle=(x,y,r,fill,attrs='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" '+attrs+'/>';
const label=(s,x,y,color,size,attrs='')=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-family="sans-serif" font-weight="bold" font-size="'+size+'" '+attrs+'>'+s+'</text>';

const seals=[
  ['plum','梅と初霞','#a33338','M32 26q-12-9-6-18 6-6 11 2 5-8 11-2 6 9-6 18 14-3 17 6 1 9-10 10l-7-3q7 11 0 17-7 5-10-7-3 12-10 7-7-6 0-17l-7 3q-11-1-10-10 3-9 17-6Z','M15 52h8m25-37h8m-2 36h4'],
  ['paper-fan','月影の扇','#27354f','M7 34 32 10l25 24-25 23Zm8 0 17 17 17-17-17-16Z','M32 51V18m0 33L21 28m11 23 11-23'],
  ['swallow','燕の印','#823943','M7 31q13-11 26-4L48 13l10 4-13 13 11 9-14-2-12 14 2-11-12 10 4-17Z','M12 21q13-2 19 5m11 16 11 7'],
  ['pine','松の印','#38665c','M6 33q4-12 21-14 5-14 15-12 10 2 9 15 11 4 7 11H43v18h9v6H19v-6h13V33Z','M13 32h39M23 25h26M37 35v16'],
  ['snow-flower','雪輪の印','#4c6080','M32 8q10 0 12 11 11-4 16 6 4 10-7 15 3 11-7 15-9 4-14-6-5 10-14 6-10-4-7-15Q0 35 4 25q5-10 16-6Q22 8 32 8Z M32 20l-4 9-10 2 8 5-2 10 8-5 8 5-2-10 8-5-10-2Z','M32 15v4m-14 6-3-3m31 3 3-3'],
  ['cormorant','水面の鵜','#34474b','M10 42q11-10 22-7l7-15q4-8 11-6l9 4-12 4-4 15 8 10H19Z','M8 52q6-4 12 0t12 0 12 0 12 0'],
  ['clover','三つ葉の印','#576237','M32 14q-5-8-12-5-9 4-3 15-13 1-13 11 1 10 13 8-3 11 7 13 9 2 9-12 8 11 16 6 9-5 0-14 13-1 11-12-2-10-15-6 0-10-8-11Z','M32 26v21m-10-15 10 6 11-8'],
  ['cloud-peak','雲峰の印','#695474','M5 42 23 19l8 11 13-17 15 29-16-5-11 9-11-9Zm3 5q8-5 16 0t16 0 16 0v7H8Z','M20 23l4 5m17-7 4 3'],
];
function makeSeal([,,ink,d,details],i){
  const paper='#fff0d5';
  const frames=['M14 8h72q6 0 6 6v72q0 6-6 6H14q-6 0-6-6V14q0-6 6-6Z','M50 7a43 43 0 1 1 0 86 43 43 0 0 1 0-86Z','M12 8h76v84H12Z'];
  const frame=frames[i%3],inverse=i%2===0;
  const field=inverse?ink:paper,mark=inverse?paper:ink;
  const chips=[[18,19],[81,24],[20,78],[76,81],[32,18],[59,83]].map(([x,y],k)=>i%2===k%2?rect(x,y,2,3,mark,'opacity=".5"'):'').join('');
  return svg(path(frame,field,'stroke="'+ink+'" stroke-width="3"')+
    '<g transform="translate(5 5) scale(.9)">'+line(frame,mark,1.2)+'</g>'+chips+
    '<g transform="translate(21 20) scale(.91)">'+path(d,mark,'fill-rule="evenodd"')+line(details,field,1.5)+'</g>');
}

const race=[
  ['apex','アペックス・レーシング','APEX','07','#e94042','#ffe9be','M5 50 27 11h10l22 39H46L32 24 18 50Z M26 49h12l4 7H22Z'],
  ['switch','スイッチバック・GP','SWITCH','18','#4689fa','#eef6ff','M6 19h28l10 12h14L44 47H24L8 36h28l-5-5H17Z'],
  ['check','チェッカーフラッグ・RS','CHECK','21','#f3bb27','#f8f4e0','M9 13h43v29H15v13H9Zm6 6v9h10v-9Zm10 9v9h10v-9Zm10-9v9h11v-9Z'],
  ['chrono','クロノメーター・GT','CHRONO','42','#24bc9c','#fff3ce','M32 14a20 20 0 1 1 0 40 20 20 0 0 1 0-40Zm0 7a13 13 0 1 0 0 26 13 13 0 0 0 0-26Zm-6-14h12v5H26ZM29 25h5v13h-5Z'],
  ['spark','スパーク・ワークス','SPARK','63','#f16941','#fff1b5','M32 8h16L36 25h17L20 57l7-21H11Z'],
  ['turbine','タービン・クラブ','TURBINE','09','#9a78ea','#f4edff','M31 12q17-2 23 12l-18 5 14 11q-5 13-19 13l-4-17-12 13Q2 39 9 24l17 4-5-16Z M31 27a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z'],
  ['brake','ブレーキゾーン・R','BRAKE','34','#ec416f','#fff0da','M8 15h45l-8 9H8Zm0 15h38l-8 9H8Zm0 15h31l-8 9H8Z'],
  ['chicane','シケイン・ラボ','CHICANE','82','#8bcf42','#f3ffdb','M12 14h46l-9 12H29l10 11-10 14H5l10-12 10-1-10-10Z'],
];
function makeRace([,,name,no,color,cream,d],i){
  const frame=['M17 17h74L80 83H8Z','M22 15h67l5 10-11 50-9 10H8Z','M18 14h71l-8 71H6Z'][i%3];
  return svg(path(frame,'#101722','stroke="'+cream+'" stroke-width="2.4"')+
    path('M17 21h73l-2 10H15Zm-7 50h72l-2 9H9Z',color)+
    '<g transform="translate(18 27) scale(.73)">'+path(d,cream,'fill-rule="evenodd"')+'</g>'+
    path('M65 40h21l-5 17H62Z',color)+label(no,73,52,'#101722',8,'text-anchor="middle"')+
    label(name,48,78,'#101722',6.6,'text-anchor="middle" font-style="italic" letter-spacing=".5"'));
}

const trails=[
  ['camp','稜線キャンプ','BASE CAMP','#bd654e','#f5d89a','M8 47 26 23l10 13 10-18 13 29Z M26 37l-6 10h13Z','M9 52h46'],
  ['paddle','湖畔パドル','LAKE CLUB','#487f82','#f7df9c','M8 38q24 17 48 0-3 18-24 18T8 38Zm16-4 22-23 6 4-23 23Z','M8 58q6-3 12 0t12 0 12 0 12 0'],
  ['hike','森のハイカー','TRAIL CLUB','#638451','#fbe4aa','M29 8h6v14l9 10-5 5-7-8-4 9 10 16-6 4-12-17 7-13-9 5-4-5 11-9Z','M46 36v20m-33 0h8'],
  ['trail-star','北極星トレイル','NORTH STAR','#584e7e','#fbe5ad','M32 8l6 17 18 7-18 6-6 18-6-18-18-6 18-7Z','M32 16v32m-16-16h32'],
  ['fire','焚き火の夜','CAMPFIRE','#ab583d','#ffdda1','M34 12q11 12 7 20 5-3 7-7 7 12-3 24-12 10-25-1-8-8-2-20 2 5 7 7-1-12 9-23Z','M19 55l29-8m-29 0 29 8'],
  ['cabin','森の小屋','PINE CABIN','#52725d','#ffdfa4','M9 37 32 14l23 23h-5v17H14V37Zm17 3v14h12V40Z','M12 57h40m-31-19h22'],
  ['ridge-lake','雪解けの湖','MELTWATER','#497293','#e7ecc3','M7 39 19 22l12 13 14-22 12 26Z','M9 44h46m-38 6h29m-24 6h20'],
  ['pines','二本松の林道','PINE WAY','#576a43','#f4d7a1','M18 10 32 31h-7l8 11H21v13h-6V42H4l8-11H7Zm27 7 12 18h-6l7 10H48v9h-6v-9h-9l7-10h-6Z','M7 57h50'],
];
function makeTrail([,,name,ink,cream,d,details],i){
  const frame=['M13 15q37-17 74 0v64q-37 23-74 0Z','M50 7a43 43 0 1 1 0 86 43 43 0 0 1 0-86Z','M14 12h72l8 21-8 50-36 11-36-11-8-50Z'][i%3];
  return svg(path(frame,ink,'stroke="#292820" stroke-width="5"')+line(frame,cream,2.8)+
    '<g transform="translate(6 6) scale(.88)">'+line(frame,cream,1.1,'stroke-dasharray="2 1.8"')+'</g>'+
    circle(65,31,9,cream,'opacity=".44"')+
    '<g transform="translate(21 19) scale(.9)">'+path(d,cream,'fill-rule="evenodd"')+line(details,cream,1.9)+'</g>'+
    path('M16 69h68l-5 12H21Z','#282820')+label(name,50,77.4,cream,6,'text-anchor="middle" letter-spacing=".55"'));
}

const pixels=[
  ['spacecraft','ピクセル宇宙船','SHIP','#5df6e9',['...##...','...##...','..####..','..####..','########','###..###','#......#']],
  ['ghost-wisp','ドットの火の玉','WISP','#cc9cff',['...##...','..####..','..#####.','.#######','##.##.##','########','##.##.##']],
  ['mushroom','ドットきのこ','SHROOM','#f984ad',['..####..','.######.','###..###','########','...##...','...##...','..####..']],
  ['heart-power','ハートゲージ','HEART','#ff6889',['.##..##.','########','########','.######.','..####..','...##...','........']],
  ['arcade-paw','ピクセル肉球','PAW','#ffd87b',['##.##.##','##.##.##','........','..####..','.######.','.######.','..####..']],
  ['pixel-wave','ドット・ウェーブ','WAVE','#83baff',['.....##.','....####','...###..','..###...','.###....','########','..######']],
  ['crystal-drop','クリスタル・ドロップ','GEM','#97f293',['...##...','..####..','.######.','########','.######.','..####..','...##...']],
  ['twin-comets','ツインコメット','2X COMET','#fca269',['..###...','.####...','###.....','......##','.....###','....###.','...##...']],
];
function makePixel([,,name,color,grid],i){
  const frame=['M18 9h64v8h9v66h-9v8H18v-8H9V17h9Z','M23 9h54v7h7v7h7v54h-7v7h-7v7H23v-7h-7v-7H9V23h7v-7h7Z'][i%2];
  const tiles=grid.flatMap((row,y)=>[...row].map((c,x)=>c==='#'?rect(26+x*6,23+y*6,6,6,color):'')).join('');
  return svg(path(frame,'#18162b','stroke="'+color+'" stroke-width="2.6"')+
    path('M17 17h10v2h-8v8h-2Zm56 0h10v10h-2v-8h-8ZM17 73h2v8h8v2H17Zm64 0h2v10H73v-2h8Z',color)+
    rect(20,69,60,12,color)+tiles+label(name,50,77.4,'#201931',6.2,'text-anchor="middle" letter-spacing=".5"'));
}

const collections=[
  [seals,'seal','和の印章',makeSeal],
  [race,'race','モータースポーツ',makeRace],
  [trails,'trail','アウトドアワッペン',makeTrail],
  [pixels,'pixel','レトロアーケード',makePixel],
];
await writeEmblemCollectionMigration({collections,startOrder:440,migration:'0065_emblem_second_wave.sql',
  description:'Add seal, motorsport, trail patch and arcade emblem collections.'});
