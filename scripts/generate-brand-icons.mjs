// Preserve the supplied Illustrator source; remove only its outer artboard and
// editor metadata in shipped assets. Raster launcher layers retain gradients.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const brand=path.join(root,'packages/frontend/public/brand');
const res=path.join(root,'packages/mobile-native/android/runner/src/main/res');
const original=await readFile(path.join(root,'assets/brand/foope-icon-source.svg'),'utf8');
const source=original.replace(/<metadata\b[\s\S]*?<\/metadata>/g,'');
if(/<(?:script|image|foreignObject|use)\b|\bon\w+\s*=|(?:href\s*=\s*["'](?!#))|url\(\s*[^#]/i.test(source))throw Error('Brand artwork must be self-contained.');
const background=/<rect\b[^>]+\/>/.exec(source)?.[0];
if(!background)throw Error('Expected the supplied rounded-square background.');
const attributes=Object.fromEntries([...background.matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
const x=Number(attributes.x),y=Number(attributes.y),width=Number(attributes.width),height=Number(attributes.height);
if(!Number.isFinite(x+y+width+height)||width!==400||height!==400)throw Error('Unexpected artwork bounds; inspect source before cropping.');
const body=source.replace(/^[\s\S]*?<svg\b[^>]*>/,'').replace(/<\/svg>\s*$/,'').split('\n').map(line=>line.trimEnd()).join('\n').trim();
const svg=content=>`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${x} ${y} ${width} ${height}">${content}</svg>\n`;
const square=svg(body);
await writeFile(path.join(brand,'foope-mark.svg'),square);
await writeFile(path.join(brand,'foope-icon.svg'),square);
for(const size of [32,180,192,512])await sharp(Buffer.from(square)).resize(size,size).png().toFile(path.join(brand,`foope-icon-${size}.png`));

const foreground=body.replace(background,'');
const {data,info}=await sharp(Buffer.from(svg(foreground))).resize(400,400).ensureAlpha().raw().toBuffer({resolveWithObject:true});
let radius=0;
for(let py=0;py<info.height;py++)for(let px=0;px<info.width;px++){
  if(data[(py*info.width+px)*info.channels+3]>0)radius=Math.max(radius,Math.hypot(px+.5-200,py+.5-200));
}
if(radius===0)throw Error('Empty launcher foreground.');
// Fit every visible point inside Android's central 66dp safe circle.
const scale=Math.min(1,32/radius*400/108),cx=x+width/2,cy=y+height/2;
const safe=svg(`<g transform="translate(${cx} ${cy}) scale(${scale}) translate(${-cx} ${-cy})">${foreground}</g>`);
const defs=/<defs\b[\s\S]*?<\/defs>/.exec(body)?.[0];
const flatBackground=svg(`${defs}${background.replace(/\s(?:rx|ry)="[^"]*"/g,'')}`);
const raster=path.join(res,'drawable-nodpi');
await mkdir(raster,{recursive:true});
await sharp(Buffer.from(safe)).resize(432,432).png().toFile(path.join(raster,'foope_launcher_foreground.png'));
await sharp(Buffer.from(flatBackground)).resize(432,432).png().toFile(path.join(raster,'foope_launcher_background.png'));
for(const layer of ['foreground','background'])await writeFile(path.join(res,`drawable/ic_launcher_${layer}.xml`),`<bitmap xmlns:android="http://schemas.android.com/apk/res/android" android:src="@drawable/foope_launcher_${layer}" android:gravity="fill" android:filter="true" />\n`);
for(const version of [26,33]){
  const directory=path.join(res,`mipmap-anydpi-v${version}`);await mkdir(directory,{recursive:true});
  await writeFile(path.join(directory,'ic_launcher.xml'),`<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n  <background android:drawable="@drawable/ic_launcher_background" />\n  <foreground android:drawable="@drawable/ic_launcher_foreground" />\n${version===33?'  <monochrome android:drawable="@drawable/ic_launcher_foreground" />\n':''}</adaptive-icon>\n`);
}
console.log(JSON.stringify({generated:'Web SVG/PNG and Android gradient/adaptive/themed icon',servedSvgBytes:Buffer.byteLength(square),nativeSafeRadiusDp:32}));
