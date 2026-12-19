import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
import {writeEmblemCollectionMigration} from './emblem-collection-writer.mjs';

const ink='#172935', bone='#f5e8ca', teal='#246559', rust='#9c383d';
const blue='#356288', silver='#abc9cc', brass='#dc9c50', plum='#544463';
const path=(d,fill)=>`<path d="${d}" fill="${fill}" fill-rule="evenodd"/>`;
const disk=(x,y,r,fill)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const svg=body=>`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 100 100">${body}</svg>`;

const designs=[
  ['stone-mask','黒曜の狼面',
    path('M16 17 36 28h28l20-11-3 34-11 17-20 18-20-18L19 51Z',ink)+
    path('m26 32 19 15-4 12-15-12Zm48 0L55 47l4 12 15-12ZM39 68l11-7 11 7-11 8Z',silver)],
  ['ridge','稜線の狼',
    path('M13 68 36 39l4-25 17 20 19 9 15 14-9 12-23 2-18 16Z',teal)+
    path('m56 44 13 6-12 2Zm3 17 25-3-9 7-20 2-11 10Z',bone)],
  ['lunar-howl','月輪の遠吠え',
    disk(50,50,40,ink)+disk(65,34,15,brass)+
    path('M23 76 40 59l4-18 13-23 10 2-3 9-11 11 10-5 4 5-13 13 3 8 17 16Z',bone)],
  ['snow-run','雪原の疾走',
    path('m8 54 17 3 20-13 13 2 10-8 4-14 8 13 12 7-4 7-15 3-10 13 14 13H66L50 65l-11-1-13 16H14l13-18Z',blue)+
    path('M12 84h69l-5 4H9Z',silver)],
  ['briar-shield','茨盾の狼',
    path('M17 16h66v38c0 14-15 28-33 34-18-6-33-20-33-34Z',rust)+
    path('m28 64 9-19-3-17 15 11 11-2 15 13-5 9-16 2-12 12Zm22-17 3 5 9-4Z',bone)],
  ['tide-wolf','潮狼',
    path('M12 72q12-5 23-15l3-20 16 9 21-6 14 7-6 13-17 4q-20 21-54 8Zm47-20 15-3-11 8Z',teal)+
    path('M14 77q24 9 43-2 16-9 30-7-7 12-26 16-24 8-47-7Z',blue)],
  ['crest-cut','切紋の狼',
    path('m12 19 30 16 11-12 1 16 15 1 20 11-6 15H61L43 86 21 65 39 46Zm42 29-9 9 12-2 9-5Zm10 12 15-4-3 6Z',plum)],
  ['frost-mask','霜面の狼',
    path('m19 20 23 12h16l23-12-5 30-8 7 3 8-21 20-21-20 3-8-8-7Z',blue)+
    path('m31 44 14 7-6 5Zm38 0-14 7 6 5ZM50 59l11 8-11 11-11-11Z',bone)],
  ['iron-fang','鉄牙の狼',
    path('M15 77 25 50l-2-26 20 11 9-18 7 19 21 9 9 10-11 14-17-4-8 13H36l14-17 23-5-22-8-16 14Z',ink)+
    path('m60 45 12 5-15 1Z',brass)],
  ['watch-ring','森の見張り狼',
    path('M50 8a42 42 0 1 0 0 84 42 42 0 0 0 0-84Zm0 7a35 35 0 1 1 0 70 35 35 0 0 1 0-70Z',teal)+
    path('m23 61 15-19 2-17 13 11 16 5 10 11-6 10-14 1-13 13Zm33-16 3 7 9-4Z',teal)],
  ['banner-pair','双狼の旗印',
    path('M12 26h76v43L50 83 12 69Z',ink)+
    path('m20 57 9-12 2-11 9 8 8 2-4 11-11 3-9 7Zm60 0-9-12-2-11-9 8-8 2 4 11 11 3 9 7Z',bone)+
    path('m44 66 6-7 6 7-6 7Z',brass)],
  ['pine-step','針葉林の狼',
    path('M11 74 28 50l-10 4 14-23-8 2 13-20 12 24-9-3 8 15 11-9 6-19 9 15 15 11-8 10-12 2-13 15Zm50-26 11-4-5 8Z',teal)],
  ['ash-howl','灰紋の遠吠え',
    path('M13 83 35 60l-1-11 13-12 10-24 13 2-6 14-7 9 14-5 5 5-13 12-2 16 26 17Z',plum)+
    path('m41 60 16-13-5 18 15 10H32Z',silver)],
  ['sun-hunter','残陽の狩狼',
    disk(54,48,36,rust)+
    path('m10 66 19-7 19-15 12 2 13-14 4 13 15 4-7 10-17 3-11 11 16 9H61l-15-11-13 6-17 5 11-12Z',bone)],
  ['folded-wolf','折鋼の狼',
    path('m13 32 25 2 9-19 15 21 23 8 6 15-20 12-18-7-13 21Z',ink)+
    path('m23 39 27 8-13 23Zm25-13 15 17-18-5Zm7 26 26-2-9 9-17 1Z',silver)],
  ['trace','狼影のレーン',
    path('M10 72h23l10-16-9-12 10-23 13 16 17-2 17 15-7 12H62L48 80H10Zm47-27 4 7 13-7Z',blue)+
    path('M11 57h19l-5 7H7Zm4-15h13l-5 7H11Z',rust)],
];

await writeEmblemCollectionMigration({
  collections:[[designs,'wolf','狼の紋章',design=>svg(design[2])]],
  startOrder:524,
  migration:'0068_wolf_crests.sql',
  description:'Add 16 individually drawn wolf crests.',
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
    .composite(layers).png().toFile(previewDirectory+'/wolf-crests.png');
}
