import sharp from 'sharp';
import {mkdir} from 'node:fs/promises';
import {writeEmblemCollectionMigration} from './emblem-collection-writer.mjs';

const midnight='#071b33', deep='#103b67', blue='#1277a5', ice='#55e5fd', ivory='#fff2d7', pale='#addcec';
const path=(d,fill)=>`<path d="${d}" fill="${fill}"/>`;
const mirror=half=>half+`<g transform="translate(100 0) scale(-1 1)">${half}</g>`;
const planes=(...shapes)=>shapes.map(([d,fill])=>path(d,fill)).join('');
const svg=body=>`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 100 100">${body}</svg>`;

const felineNose=planes(['M39 64 50 61 61 64 57 70 50 75 43 70Z',midnight],['M44 65h12l-6 4Z',pale],['M48 73h4l2 7 8 1-5 4-7-3-7 3-5-4 8-1Z',midnight]);
const designs=[
  ['tiger','蒼炎の虎',
    'M50 13 64 14 78 17 89 10 96 19 93 35 89 42 95 56 89 59 93 71 84 68 87 79 71 80 63 89 50 94 37 89 29 80 13 79 16 68 7 71 11 59 5 56 11 42 7 35 4 19 11 10 22 17 36 14Z',
    [['M10 19 18 16 29 26 18 36 11 29Z',blue],['M13 21 19 20 24 26 16 29Z',ivory],['M48 18 30 20 20 32 15 48 24 43 19 55 30 51 25 64 40 60 47 46Z',blue],['M48 19 34 24 27 31 37 29 32 37 44 33Z',ice],['M20 43 34 39 46 51 35 49 29 44Z',midnight],['M20 54 32 49 43 53 35 59 29 55Z',ivory],['M26 69 16 65 21 75 34 75 39 85 50 89 50 77 46 66 40 59Z',ivory],['M16 58 29 59 21 63 31 64 26 68 37 66 35 72 23 70Z',deep],['M17 45 23 34 30 32 24 39Zm24-21 5 13-9 1 5 6-11-5Z',midnight],['M30 52 39 53 34 56Z',midnight],['M39 83 49 88 46 82Z',ice]],
    felineNose],
  ['owl','氷羽のフクロウ',
    'M50 23 70 16 91 9 86 32 94 48 87 55 92 69 79 67 82 77 67 75 66 85 50 95 34 85 33 75 18 77 21 67 8 69 13 55 6 48 14 32 9 9 30 16Z',
    [['M16 17 37 25 49 35 49 54 37 76 29 65 19 62 23 52 14 46 21 34Z',blue],['M16 17 37 28 27 29 18 25Zm6 18 21 4-9 6-16-3Z',ice],['M19 46 33 40 47 47 41 58 27 60Z',ivory],['M24 47 35 44 42 49 36 55 29 54Z',deep],['M31 47 37 48 35 51 31 51Z',ice],['M18 57 30 65 36 61 42 61 39 72 44 68 48 77 50 89 38 81 36 71 29 73 24 63Z',pale],['M23 58 35 63 31 66 38 67 36 71 28 69Zm17 17 7 7-3-11Z',deep]],
    planes(['M44 52 50 47 56 52 50 68Z',midnight],['M48 53 50 51 53 53 50 60Z',ivory])],
  ['bear','氷牙の熊',
    'M50 15 66 16 78 19 85 14 94 20 96 29 90 39 91 49 97 64 89 64 91 77 79 75 71 87 60 87 50 95 40 87 29 87 21 75 9 77 11 64 3 64 9 49 10 39 4 29 6 20 15 14 22 19 34 16Z',
    [['M10 23 15 19 23 23 18 33 11 30Z',blue],['M13 24 18 22 20 25 15 28Z',ivory],['M49 21 32 20 22 26 14 45 20 50 10 59 25 57 17 69 31 67 37 78 50 84Z',blue],['M48 22 32 24 25 31 39 26 46 34Z',ice],['M17 46 30 38 43 43 40 51 30 48 24 51Z',midnight],['M25 48 33 45 40 49 34 52Z',ivory],['M23 58 36 52 47 54 50 63 50 87 39 83 34 77 27 76 33 68 21 70 30 62Z',ivory],['M39 75 49 80 48 88 42 84Z',ice],['M16 54 26 51 21 58 30 56 24 62 12 63Z',deep]],
    felineNose],
  ['eagle','氷刃の鷲',
    'M50 22 68 16 95 8 90 25 97 23 88 42 94 38 86 60 91 58 74 77 65 75 62 87 50 94 38 87 35 75 26 77 9 58 14 60 6 38 12 42 3 23 10 25 5 8 32 16Z',
    [['M12 16 36 24 49 35 41 51 29 62 37 70 41 82 50 88 50 57 26 41Z',blue],['M11 15 39 28 29 29 13 23Zm3 17 25 9-9 3-9-5Z',ice],['M15 44 30 46 47 43 39 53 29 56 23 53Z',ivory],['M28 49 39 47 35 52Z',midnight],['M19 56 31 61 44 54 41 64 46 63 41 71 46 78 40 76 37 69 29 71 24 63Z',pale]],
    planes(['M42 51 50 44 58 51 62 65 50 80 38 65Z',midnight],['M45 54 50 49 55 54 57 64 50 73 51 65 44 63Z',ivory],['M46 58 50 54 51 61Z',ice])],
  ['lynx','極光の山猫',
    'M50 16 69 23 81 4 83 18 92 10 90 38 95 53 87 59 95 66 85 69 89 76 74 73 76 83 63 82 50 94 37 82 24 83 26 73 11 76 15 69 5 66 13 59 5 53 10 38 8 10 17 18 19 4 31 23Z',
    [['M14 22 28 30 18 41Z',ice],['M17 26 24 31 17 34Z',ivory],['M46 24 30 27 20 40 13 52 25 48 22 57 34 53 48 44Z',blue],['M23 42 32 32 46 27 40 36 28 38Z',ice],['M24 50 34 44 45 49 36 58 28 55Z',ivory],['M30 51 40 49 35 55Z',midnight],['M18 58 31 60 38 56 49 60 50 86 40 84 35 76 23 78 27 68 15 70 21 64Z',ivory],['M21 57 28 59 25 63 33 62 29 66 38 65 34 71 28 69Z',deep],['M39 80 49 88 46 80Z',ice]],
    felineNose],
  ['ram','蒼角の牡羊',
    'M50 23 62 21 69 12 81 9 92 16 96 31 91 48 81 58 84 65 73 69 69 83 50 94 31 83 27 69 16 65 19 58 9 48 4 31 8 16 19 9 31 12 38 21Z',
    [['M36 22 29 16 19 14 12 20 10 32 15 45 24 52 32 45 28 38 22 43 18 37 17 27 23 22 30 27Z',ivory],['M19 14 13 22 12 32 17 43 24 48 29 45 24 51 15 45 10 32 12 20Z',ice],['M13 27 18 30 18 34 11 31Zm1 10 6 1 1 3-5 1Zm7-20 3 5-4 2-4-3Zm9 2 2 6-3-1-3-5Z',deep],['M48 28 38 25 26 36 27 51 17 57 26 64 35 64 32 76 39 84 50 89Z',blue],['M39 31 45 29 50 38 45 52 39 47 30 43Z',ice],['M29 49 40 47 45 54 37 57Z',ivory],['M34 52 41 51 38 55Z',midnight],['M38 59 47 55 50 65 50 86 42 82 36 75Z',ivory]],
    felineNose],
  ['falcon','蒼雷の隼',
    'M50 10 63 15 71 22 91 18 87 33 94 37 88 48 91 58 79 58 83 69 72 66 70 77 62 76 50 94 38 76 30 77 28 66 17 69 21 58 9 58 12 48 6 37 13 33 9 18 29 22 37 15Z',
    [['M49 15 39 20 31 28 17 24 22 37 13 40 22 49 16 54 30 54 23 62 35 60 35 72 44 70 50 88Z',blue],['M49 17 39 22 33 30 43 26 48 32Z',ice],['M18 31 33 36 46 35 41 44 32 47 24 44Z',ivory],['M25 39 38 39 34 43 29 43Z',midnight],['M23 47 34 50 43 45 43 61 48 70 50 85 42 75 38 65 32 66 34 56 23 55Z',pale],['M30 48 35 50 37 63 33 60 30 63Z',deep]],
    planes(['M43 47 50 41 57 47 58 58 50 73 42 58Z',midnight],['M46 49 50 46 54 49 54 56 50 64 49 57 46 56Z',ivory])],
  ['panther','蒼月の黒豹',
    'M50 15 66 17 75 21 86 16 93 20 96 29 92 37 87 41 94 54 87 55 91 68 83 67 83 76 73 75 65 87 50 94 35 87 27 75 17 76 17 67 9 68 13 55 6 54 13 41 8 37 4 29 7 20 14 16 25 21 34 17Z',
    [['M11 23 18 22 25 28 18 35 12 31Z',blue],['M14 24 19 25 20 28 15 29Z',ivory],['M48 20 33 21 24 29 17 42 12 51 24 48 21 58 35 53 44 62 49 54Z',deep],['M48 20 33 24 27 29 39 26 44 33 41 36 49 34Z',ice],['M16 48 26 38 40 41 47 49 39 51 33 45 26 44Z',blue],['M23 50 31 46 41 52 35 55 29 53Z',ivory],['M29 50 37 51 34 53Z',midnight],['M27 57 39 54 49 60 50 89 38 84 32 76 24 75 27 67 18 65Z',blue],['M31 64 40 58 49 63 50 82 39 78 35 71 27 71Z',ivory],['M15 59 27 55 22 61 31 61 25 67 17 66Zm23 20 11 10-2-7Z',ice]],
    felineNose],
];
function render([,,outline,half,center]){
  return svg(path(outline,midnight)+mirror(planes(...half))+center);
}
await writeEmblemCollectionMigration({
  collections:[[designs,'frost','蒼牙の獣章',render]],
  startOrder:556,
  migration:'0071_frost_animal_crests.sql',
  description:'Add detailed front-facing animal emblems with ice-blue highlights.',
});

const previewDirectory=process.argv[2];
if(previewDirectory){
  await mkdir(previewDirectory,{recursive:true});
  const layers=[];
  for(const [index,design] of designs.entries()){
    const left=index%4*152;
    const top=Math.floor(index/4)*166;
    const input=Buffer.from(render(design));
    layers.push({input:await sharp(input).resize(122,122).png().toBuffer(),left:left+15,top:top+5});
    layers.push({input:await sharp(input).resize(32,32).png().toBuffer(),left:left+60,top:top+128});
  }
  await sharp({create:{width:608,height:332,channels:3,background:'#d0d7df'}})
    .composite(layers).png().toFile(previewDirectory+'/frost-animal-crests.png');
}
