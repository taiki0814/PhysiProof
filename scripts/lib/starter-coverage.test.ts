import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {describe,it,expect} from 'vitest';
import {starterRoadLoops,type StarterRoadLoop} from '../../packages/backend/src/data/starterRoadLoops';
import {selectStarterRoadOutlines} from '../../packages/backend/src/services/starterRoadSelection';
let SQLite:any;
try{SQLite=createRequire(import.meta.url)('node:sqlite').DatabaseSync;}catch{}
(SQLite?describe:describe.skip)('nationwide standard-size road coverage',()=>{
  it('can select20 disjoint areas in every prefecture across repeatable draws',()=>{
    const db=new SQLite(':memory:');
    try{
      db.exec('CREATE TABLE starter_road_supplements(source_key TEXT PRIMARY KEY,prefecture_code TEXT,source_way_ids_json TEXT,area_sqm REAL,latitude REAL,longitude REAL,outline_json TEXT);');
      const folder=new URL('../../packages/backend/migrations/',import.meta.url);
      for(const name of readdirSync(folder).filter(n=>/^\d{4}_starter_street_blocks(?:_\d+)?\.sql$/.test(n)).sort())db.exec(readFileSync(new URL(name,folder),'utf8'));
      for(const code of Object.keys(starterRoadLoops)){
        const rows=db.prepare('SELECT * FROM starter_road_supplements WHERE prefecture_code=? ORDER BY source_key LIMIT 128').all(code);
        const extra:StarterRoadLoop[]=rows.map((r:any)=>[JSON.parse(r.source_way_ids_json)[0],r.area_sqm,r.latitude,r.longitude,JSON.parse(r.outline_json)]);
        for(let seed=1;seed<=5;seed++){
          let state=seed;
          const random=()=>((state=(1664525*state+1013904223)>>>0)/4294967296);
          const selected=selectStarterRoadOutlines(code,20,'medium',[],random,extra);
          expect.soft(selected.outlines.length,`${code}, draw ${seed}`).toBe(20);
        }
      }
    }finally{db.close();}
  },30000);
});
