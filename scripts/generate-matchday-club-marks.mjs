import {writeEmblemCollectionMigration} from './emblem-collection-writer.mjs';

const path=(d,ink)=>'<path fill="'+ink+'" fill-rule="evenodd" d="'+d+'"/>';
const disk=(cx,cy,r,ink)=>'<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="'+ink+'"/>';
const type=(text,x,y,size,ink)=>'<text x="'+x+'" y="'+y+'" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="'+size+'" fill="'+ink+'">'+text+'</text>';
const svg=art=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="160" height="160">'+art+'</svg>';

const navy='#182d49',blue='#2d65a1',cream='#fff2d4',red='#a02b38',wine='#6c2940',green='#234a36';
const marks=[
  ['breakwater','防波堤と水平線',svg(
    path('M10 55h19V40h19V25h19V10h19v49L10 78Z',navy)+
    path('M10 84 86 65v12L10 96Z',blue))],
  ['rail-monogram','Rと線路のモノグラム',svg(
    path('M18 17h40q21 0 21 22 0 14-12 20l20 24H68L49 61H34v22H18Zm16 14v16h24q6 0 6-8t-6-8Z',wine)+
    path('M7 17h6v66H7Z',wine))],
  ['tern','海燕のシルエット',svg(
    path('M5 27q20-5 44 15 14-15 26-14 8 0 15 6l6 2-9 6q-11 0-18 11l-5 9-17-3-11 18 1-15-17 9 11-18Q18 37 5 27Z',navy)+
    path('M45 76h13l-7 12H38Z',red))],
  ['river-quarter','川筋の四分割盾',svg(
    path('M11 11h78v43q0 24-39 41Q11 78 11 54Z',navy)+
    path('M17 17h66v37q0 20-33 34Q17 74 17 54Z',cream)+
    path('M17 17h33v34H17Zm33 34h33v3q0 20-33 34Z',blue)+
    path('M17 63q16-15 33-8t33-5v7q-17 12-33 5t-31 8Z',navy))],
  ['yard','煉瓦工場のワードマーク',svg(
    path('M10 42V11h10v21l18-12v12l18-12v12l18-12v12h16v10Z',red)+
    path('M10 48h80v29H10Z',red)+type('YARD',50,70,23,cream)+path('M10 82h80v5H10Z',red))],
  ['mill-ribbon','羽根車と交差線',svg(
    path('M48 13h12v27h26v12H60v27H48V52H21V40h27Z',green)+
    path('M24 14 80 70l-8 8L16 22Zm48 0 8 8-56 56-8-8Z',green)+
    disk(54,46,8,cream))],
  ['north-bank','北岸の刺繍円章',svg(
    disk(50,50,45,navy)+disk(50,50,41,cream)+disk(50,50,38,navy)+
    type('NORTH BANK',50,31,9,cream)+
    path('M25 61V42h6l9 12V42h6v19h-6l-9-12v12Zm27-19h13q8 0 8 5 0 3-3 5 4 1 4 4 0 5-8 5H52Zm6 4v4h7q2 0 2-2t-2-2Zm0 8v3h8q2 0 2-2t-2-1Z',cream)+
    path('M35 70h30v3H35Z',cream))],
  ['stilt-heron','白鷺と杭',svg(
    path('M27 80 32 54 18 44l30-2 8-15q4-8 13-8l18 5-18 3q-7 5-7 15l12 11-20-2-12 8-4 21Z',green)+
    path('M17 84h60v7H17Z',green)+path('M22 20h13v15H22Z','#a65f42'))],
  ['cliff-standard','断崖の縦章',svg(
    path('M28 7h44v62L50 95 28 69Z',wine)+
    path('M35 14h30v24H35Z',cream)+
    path('M35 64l9-20 7 10 8-14 6 25-15 18Z',cream))],
  ['switch-monogram','SとCの切り文字',svg(
    path('M12 20h49v12H25v12h25v12H12Zm0 42h37v12H12Z',blue)+
    path('M88 42H61v28h27v13H48V29h40Z',navy))],
  ['twin-arch','双門の街章',svg(
    path('M9 82V37h6V19h12V9h11v10h11v15h4V19h11V9h11v10h10v18h6v45H61V62q0-11-11-11T39 62v20ZM20 42v24h9V42Zm51 0v24h9V42Z',red)+
    path('M9 87h82v6H9Z',wine))],
  ['tide-diamond','潮目の菱形章',svg(
    path('M50 5 95 50 50 95 5 50Z',navy)+
    path('M50 16 82 48 53 38 27 51l-9-1Zm-23 46 28-14 30 6-13 13-17-5-19 9Zm19 19 13-7 5 2-14 8Z',cream))],
];
await writeEmblemCollectionMigration({
  collections:[[marks,'match','クラブスタンダード',design=>design[2]]],
  startOrder:475,migration:'0066_matchday_club_marks.sql',
  description:'Add individually composed football marks informed by modern club identities.',
});
