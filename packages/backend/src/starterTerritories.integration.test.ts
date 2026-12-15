import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {beforeEach,afterEach,describe,it,expect} from 'vitest';
import type {D1Database} from '@cloudflare/workers-types';
import {starterCaptureStatements} from './services/starterTerritories';
import {parseRegion} from './services/battleMapEngine';

type Native={exec:(sql:string)=>void;close:()=>void;prepare:(sql:string)=>{get:(...v:unknown[])=>Record<string,unknown>|undefined;
  all:(...v:unknown[])=>Record<string,unknown>[];run:(...v:unknown[])=>{changes:number}}};
let SQLite:(new(path:string)=>Native)|undefined;
try{SQLite=createRequire(import.meta.url)('node:sqlite').DatabaseSync;}catch{}
let native:Native,maxBinds=0;
class Statement{
  constructor(readonly sql:string,readonly values:unknown[]=[]){}
  bind(...values:unknown[]){maxBinds=Math.max(maxBinds,values.length);if(values.length>100)throw Error('D1 bind limit');return new Statement(this.sql,values);}
  async first<T>(){return native.prepare(this.sql).get(...this.values) as T??null;}
  async all<T>(){return{results:native.prepare(this.sql).all(...this.values) as T[],success:true};}
  async run(){return this.execute();}
  execute(){return{meta:native.prepare(this.sql).run(...this.values),success:true};}
}
const db={prepare:(sql:string)=>new Statement(sql),async batch(statements:Statement[]){
  if(statements.length>40)throw Error('Too many statements');
  native.exec('BEGIN');try{const result=statements.map(s=>s.execute());native.exec('COMMIT');return result;}
  catch(e){native.exec('ROLLBACK');throw e;}
}} as unknown as D1Database;
const migration=(n:string)=>readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8');
const shape=parseRegion(JSON.stringify([[35,139],[35,139.0002],[35.001,139.0002],[35.001,139]]));
function seed(n:number){
  const insert=native.prepare('INSERT INTO starter_territories(id,geometry_json,area_sqm) VALUES(?,?,?)');
  for(let i=0;i<n;i++)insert.run(crypto.randomUUID(),JSON.stringify(shape.geometry),2000);
}
(SQLite?describe:describe.skip)('bounded starter capture and additive count migration',()=>{
  beforeEach(()=>{
    native=new SQLite!(':memory:');maxBinds=0;
    native.exec('CREATE TABLE territory_map_revision(id INTEGER PRIMARY KEY,revision INTEGER);INSERT INTO territory_map_revision VALUES(1,1);');
    native.exec(migration('0057_add_starter_territories.sql'));seed(1);
    native.exec(migration('0058_expand_starter_territory_limit.sql'));
  });
  afterEach(()=>native.close());
  it('preserves the old record and enforces512 even for direct SQL writes',()=>{
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(1);
    seed(511);expect(()=>seed(1)).toThrow('starter territory limit');
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(512);
  });
  it('partially captures512 records with bounded statements/bindings, then deletes all remainders',async()=>{
    seed(511);
    const half=parseRegion(JSON.stringify([[35,139],[35,139.0002],[35.0005,139.0002],[35.0005,139]]));
    const partial=await starterCaptureStatements(db,half);
    expect(partial.length).toBeLessThanOrEqual(27);await db.batch(partial);
    const rows=native.prepare('SELECT area_sqm FROM starter_territories').all();
    expect(rows).toHaveLength(512);expect(rows.every(r=>Number(r.area_sqm)>0&&Number(r.area_sqm)<2000)).toBe(true);
    const all=await starterCaptureStatements(db,shape);expect(all.length).toBeLessThanOrEqual(7);await db.batch(all);
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(0);
    expect(maxBinds).toBeLessThanOrEqual(100);
  });
  it('rejects a stale capture atomically after concurrent starter edits',async()=>{
    seed(30);const patches=await starterCaptureStatements(db,shape);
    native.exec("UPDATE starter_territories SET created_at='2026-12-15 00:00:00'");
    await expect(db.batch(patches)).rejects.toThrow();
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(31);
  });
});
