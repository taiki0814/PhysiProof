// The supplied SVG is the source of truth. Preserve its colors and proportions.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const brand=path.join(root,'packages/frontend/public/brand');
const res=path.join(root,'packages/mobile-native/android/runner/src/main/res');
const source=await readFile(path.join(brand,'foope-mark.svg'),'utf8');
if(/<(?:script|image|foreignObject|use)\b|(?:href|onload)\s*=/i.test(source))throw Error('Brand artwork must be self-contained.');
const box=/viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(source);
if(!box)throw Error('Expected origin-based SVG viewBox.');
const width=Number(box[1]),height=Number(box[2]),body=source.replace(/^[\s\S]*?<svg\b[^>]*>/,'').replace(/<\/svg>\s*$/,'');
const scale=430/Math.max(width,height),x=(512-width*scale)/2,y=(512-height*scale)/2;
const square=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#ffffff"/><g transform="translate(${x} ${y}) scale(${scale})">${body}</g></svg>\n`;
await writeFile(path.join(brand,'foope-icon.svg'),square);
for(const size of [32,180,192,512])await sharp(Buffer.from(square)).resize(size,size).png().toFile(path.join(brand,`foope-icon-${size}.png`));
// Android's adaptive mask may be a circle or rounded square. The entire artwork
// fits inside the central 66dp safe circle of a 108dp foreground, without crop.
const foregroundScale=56/Math.max(width,height),tx=(108-width*foregroundScale)/2,ty=(108-height*foregroundScale)/2;
const fills=Object.fromEntries([...source.matchAll(/\.([\w-]+)\s*\{\s*fill:\s*(#[a-f\d]{6});\s*\}/gi)].map(m=>[m[1],m[2]]));
const paths=[];
for(const m of source.matchAll(/<(path|circle)\b([^>]*)\/>/g)){
 const a=Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(v=>[v[1],v[2]]));
 const fill=fills[a.class];if(!fill)throw Error('Unsupported artwork fill.');
 let d=a.d;if(m[1]==='circle'){const cx=Number(a.cx),cy=Number(a.cy),r=Number(a.r);d=`M${cx-r},${cy} a${r},${r} 0,1 0 ${2*r},0 a${r},${r} 0,1 0 ${-2*r},0 Z`;}
 if(!d||a.transform)throw Error('Unsupported artwork geometry.');
 paths.push(`    <path android:fillColor="${fill}" android:pathData="${d}" />`);
}
if(paths.length!==[...source.matchAll(/<(?:path|circle)\b/g)].length||/<(?:rect|ellipse|polygon|polyline|line)\b|\btransform=/i.test(body)||!paths.length)throw Error('Unsupported SVG primitives; update converter rather than dropping artwork.');
await writeFile(path.join(res,'drawable/ic_launcher_foreground.xml'),`<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">\n  <!-- Generated from public/brand/foope-mark.svg; do not edit by hand. -->\n  <group android:scaleX="${foregroundScale}" android:scaleY="${foregroundScale}" android:translateX="${tx}" android:translateY="${ty}">\n${paths.join('\n')}\n  </group>\n</vector>\n`);
await mkdir(path.join(res,'mipmap-anydpi-v33'),{recursive:true});
await writeFile(path.join(res,'mipmap-anydpi-v33/ic_launcher.xml'),`<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n  <background android:drawable="@color/launcher_background" />\n  <foreground android:drawable="@drawable/ic_launcher_foreground" />\n  <monochrome android:drawable="@drawable/ic_launcher_foreground" />\n</adaptive-icon>\n`);
console.log('Generated Web SVG/PNG and Android adaptive/themed launcher artwork.');
