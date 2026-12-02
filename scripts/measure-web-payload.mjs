// Run after: npm run build --workspace=@my-app/frontend -- --manifest
// Counts static dependency closures, not dynamically imported map tiles/assets.
import {readFile, writeFile, mkdir, stat} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const dist=path.join(root,'packages/frontend/dist');
const manifest=JSON.parse(await readFile(path.join(dist,'.vite/manifest.json'),'utf8'));
const entry=Object.keys(manifest).find(key=>manifest[key].isEntry);
if(!entry)throw new Error('Missing build entry');
function closure(keys){
  const seen=new Set(),files=new Set();
  function visit(key){if(seen.has(key))return;seen.add(key);const chunk=manifest[key];if(!chunk)throw new Error(`Missing chunk ${key}`);files.add(chunk.file);for(const css of chunk.css??[])files.add(css);for(const dep of chunk.imports??[])visit(dep);}
  keys.forEach(visit);return [...files];
}
async function measure(keys){const files=await Promise.all(closure(keys).map(async file=>{const bytes=await readFile(path.join(dist,file));return{file,bytes:bytes.length,gzip_bytes:gzipSync(bytes,{level:9}).length};}));return{bytes:files.reduce((n,f)=>n+f.bytes,0),gzip_bytes:files.reduce((n,f)=>n+f.gzip_bytes,0),files};}
const routes={};
for(const name of ['LoginPage','Dashboard','AdminDashboard']){
  const route=Object.keys(manifest).find(key=>key.endsWith(`/pages/${name}.tsx`));
  routes[name]=await measure(route?[entry,route]:[entry]);
}
const apk=await stat(path.join(root,'output/android/foope-0.3.4.apk')).catch(()=>null);
const result={label:process.argv[2]??'current',node:process.version,method:'Production build, static JS/CSS dependency closure, gzip level9 per file. Excludes HTML, fonts, images, dynamic map engine/worker, tiles and API; not browser transfer, RAM, CPU or battery.',entry:await measure([entry]),routes,apk_bytes:apk?.size??null};
await mkdir(path.join(root,'output/performance'),{recursive:true});
const target=path.join(root,'output/performance',`${result.label}.json`);
await writeFile(target,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({report:target,entry:result.entry.bytes,entry_gzip:result.entry.gzip_bytes,routes:Object.fromEntries(Object.entries(routes).map(([k,v])=>[k,{bytes:v.bytes,gzip_bytes:v.gzip_bytes}])),apk_bytes:result.apk_bytes},null,2));
