import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
import {writeEmblemCollectionMigration} from './emblem-collection-writer.mjs';

const ink='#172935', bone='#f5e8ca', teal='#246559', rust='#9c383d';
const blue='#356288', silver='#abc9cc', brass='#dc9c50', plum='#544463';
const path=(d,fill)=>`<path d="${d}" fill="${fill}" fill-rule="evenodd"/>`;
const disk=(x,y,r,fill)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const svg=body=>`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 100 100">${body}</svg>`;

const designs=[
  ['eagle','断崖の鷲',path('M10 22 42 37h16l32-15-13 27-14 8-13 26-13-26-14-8Z',ink)+path('m40 44 10 6 10-6-10 21Z',brass)],
  ['panther','黒豹の横顔',path('M16 73 26 46l-3-14 11-10 13 11 27 3 16 13-9 17H67L49 85Zm43-28 11 2-8 6Zm5 12 13 1-7 5Z',ink)],
  ['stag','稜角の牡鹿',path('m10 16 8 3 6 17 12 6-3-14 7-4 7 24h6l7-24 7 4-3 14 12-6 6-17 8-3-5 24-18 12-5 22-12 12-12-12-5-22-18-12Z',teal)+path('m45 62 5 6 5-6-5 15Z',bone)],
  ['shark','潮流の鮫',path('M9 57 29 49 48 22l4 23 22 2 17 12-13 10H50L34 81l1-15Zm54-2 9-3-3 7Z',blue)+path('m20 77 17-4-7 9H12Z',silver)],
  ['raven','鉄羽の鴉',path('M13 79 38 52l-3-21 15-10 16 4 23 13-22 4-9 23-20 20Zm40-46 10 2-10 5Z',plum)+path('m17 78 22-6-10 9Z',silver)],
  ['boar','鋼牙の猪',path('m11 65 20-30 12-11 11 11 17 3 16 12-7 22H59L44 82H22Zm48-18 10 2-7 5Z',rust)+path('M55 65q13 0 19-13l2 12-10 9H52Z',bone)],
  ['lynx','山猫の双耳',path('m21 14 17 19h24l17-19-3 42-10 7 9 3-25 21-25-21 9-3-10-7Z',plum)+path('m31 48 15 8-10 5Zm38 0-15 8 10 5ZM43 69l7-5 7 5-7 7Z',bone)],
  ['cobra','蛇紋の盾',path('M50 10 84 23 78 65 50 89 22 65 16 23Z',ink)+path('M50 23 67 31 65 46 54 55v8l12 3-16 10-9-7V54L30 46l3-15Zm-12 11 2 9 7-5Zm24 0-2 9-7-5Z',brass)],
  ['bear','北壁の熊',path('m11 71 8-33 10-11 14 3 9-10 12 4 4 11 18 10 5 14-12 12H56L41 84H22Zm49-26 12 3-10 5Z',ink)+path('m69 63 15-5-5 9H66Z',silver)],
  ['manta','深海のマンタ',path('M7 27 40 43l10-9 10 9 33-16-17 32-19 8-7 20-7-20-19-8Z',blue)+path('m22 40 22 12-5 7Zm56 0L56 52l5 7Z',silver)],
  ['rhino','突角の犀',path('m10 75 14-29 26-13 12 7 11-2 14-21-2 30 5 12-14 15H52l-16 9Zm48-25 13-3-9 8Z',teal)+path('m67 63 16-6-6 10Z',bone)],
  ['scorpion','砂鉄の蠍',path('m16 49 7-12 8 9-3 12 17 10h10l17-10-3-12 8-9 7 12-4 16-22 17H42L20 65Zm28 14V46l15-13-7-7-9 6-7-6 12-13 16 2 10 17-18 19v12Z',rust)],
  ['ibex','岩角のアイベックス',path('M20 74 35 49 23 34 23 17l9-5 2 19 16 12 9-3-14-16 4-11 11-3-4 13 18 18 14 13-7 12-18 1-13 18Zm45-24 10 4-10 3Z',ink)],
  ['orca','白波のシャチ',path('M9 62q16-23 39-25l-2-18 19 16q21 0 28 14l-13 14-27 2-16 14-11-6 8-11Z',ink)+path('M58 48q11-10 19-4l-7 9H58Zm-7 11 35-6-8 7-24 3Z',bone)],
  ['dragonfly','蒼翼の蜻蛉',path('M9 23 40 33l8 14-2-20 4-6 4 6-2 20 8-14 31-10-17 25-18 7 25-2-14 15-12-5-5 23-5-23-12 5-14-15 25 2-18-7Z',teal)+path('m21 33 17 7 5 8Zm58 0-17 7-5 8Z',silver)],
  ['phoenix','黎明の火鳥',path('M10 27 34 46l12 8-3-15 7-14 11-6 14 7-14 5-3 22 12-7 20-19-8 34-25 12-7 15-7-15-25-12Z',rust)+path('m27 53 23 12 23-12-12 12-11 5-11-5Z',brass)],
];

await writeEmblemCollectionMigration({
  collections:[[designs,'wild','野生の紋章',design=>svg(design[2])]],
  startOrder:540,
  migration:'0070_wild_crests.sql',
  description:'Add 16 individually drawn wildlife crests.',
});

const previewDirectory=process.argv[2];
if(previewDirectory){
  await mkdir(previewDirectory,{recursive:true});
  const layers=[];
  for(const [index,[,,body]] of designs.entries()){
    const left=index%8*104;
    const top=Math.floor(index/8)*130;
    const input=Buffer.from(svg(body));
    layers.push({input:await sharp(input).resize(92,92).png().toBuffer(),left:left+6,top:top+4});
    layers.push({input:await sharp(input).resize(28,28).png().toBuffer(),left:left+38,top:top+96});
  }
  await sharp({create:{width:832,height:260,channels:3,background:'#c6ccd0'}})
    .composite(layers).png().toFile(previewDirectory+'/wild-crests.png');
}

