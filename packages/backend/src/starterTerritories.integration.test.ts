import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {beforeEach,afterEach,describe,it,expect} from 'vitest';
import type {D1Database} from '@cloudflare/workers-types';
import {starterCaptureStatements} from './services/starterTerritories';
import {parseRegion} from './services/battleMapEngine';
import {publishStarterAreas,readStarterPublicationState} from './services/starterPublication';
import {selectStarterRoadOutlines} from './services/starterRoadSelection';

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
  execute(){
    const stmt=native.prepare(this.sql);
    return this.sql.startsWith('SELECT')
      ? {results:stmt.all(...this.values),success:true}
      : {meta:stmt.run(...this.values),success:true};
  }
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
    native.exec(migration('0059_nationwide_starter_population.sql'));
    native.exec(migration('0061_index_starter_territory_bounds.sql'));
  });
  afterEach(()=>native.close());
  it('preserves the old record and enforces2048 even for direct SQL writes',()=>{
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(1);
    seed(2047);expect(()=>seed(1)).toThrow('starter territory limit');
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(2048);
  });
  it('partially captures2048 records with bounded statements/bindings, then deletes all remainders',async()=>{
    seed(2047);
    const half=parseRegion(JSON.stringify([[35,139],[35,139.0002],[35.0005,139.0002],[35.0005,139]]));
    const partial=await starterCaptureStatements(db,half);
    expect(partial.length).toBeLessThanOrEqual(20);await db.batch(partial);
    const rows=native.prepare('SELECT area_sqm FROM starter_territories').all();
    expect(rows).toHaveLength(2048);expect(rows.every(r=>Number(r.area_sqm)>0&&Number(r.area_sqm)<2000)).toBe(true);
    const all=await starterCaptureStatements(db,shape);expect(all.length).toBeLessThanOrEqual(7);await db.batch(all);
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(0);
    expect(maxBinds).toBeLessThanOrEqual(100);
  });
  it('tracks every component of a legacy area and refreshes its bounds after edits and deletion',async()=>{
    if (shape.geometry.type !== 'Polygon') throw new Error('Fixture requires one polygon');
    const part=shape.geometry.coordinates;
    const shifted=part.map(ring=>ring.map(([lng,lat])=>[lng+1,lat]));
    native.prepare('UPDATE starter_territories SET geometry_json=?')
      .run(JSON.stringify({type:'MultiPolygon',coordinates:[part,shifted]}));
    expect(native.prepare('SELECT west,east FROM starter_territory_bounds').get())
      .toEqual({west:139,east:140.0002});
    await db.batch(await starterCaptureStatements(db,shape));
    expect(native.prepare('SELECT west,east FROM starter_territory_bounds').get())
      .toEqual({west:140,east:140.0002});
    native.exec('DELETE FROM starter_territories');
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territory_bounds').get()?.n).toBe(0);
  });
  it('rejects a stale capture atomically after concurrent starter edits',async()=>{
    seed(30);const patches=await starterCaptureStatements(db,shape);
    native.exec("UPDATE starter_territories SET created_at='2026-12-15 00:00:00'");
    await expect(db.batch(patches)).rejects.toThrow();
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(31);
  });
  it('publishes exactly20 with a durable receipt, atomically rejecting retries',async()=>{
    native.exec("CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT);INSERT INTO users VALUES('admin','admin');CREATE TABLE territories(geometry_json TEXT,area_polygon TEXT,team_id TEXT);");
    const outlines=selectStarterRoadOutlines('JP-13',20,'medium',[],()=>0.25).outlines;
    expect(outlines).toHaveLength(20);
    const delivery={operation:crypto.randomUUID(),prefecture:'JP-13'};
    await publishStarterAreas(db,'admin',outlines,delivery);
    expect(native.prepare('SELECT added_count FROM starter_population_batches').get()?.added_count).toBe(20);
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(21);
    // Delete this disposable fixture's areas to prove the receipt survives capture.
    native.exec('DELETE FROM starter_territories');
    await expect(publishStarterAreas(db,'admin',outlines,delivery)).rejects.toThrow();
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(0);
    expect(maxBinds).toBeLessThanOrEqual(100);
  });
  it('rolls back all publication rows if the map changes before the transaction',async()=>{
    native.exec("CREATE TABLE users(id TEXT PRIMARY KEY,role TEXT);INSERT INTO users VALUES('admin','admin');CREATE TABLE territories(geometry_json TEXT,area_polygon TEXT,team_id TEXT);");
    const outlines=selectStarterRoadOutlines('JP-13',20,'medium',[],()=>0.3).outlines;
    const delivery={operation:crypto.randomUUID(),prefecture:'JP-13'};
    const snapshot=await readStarterPublicationState(db);
    native.exec('UPDATE territory_map_revision SET revision=revision+1');
    await expect(publishStarterAreas(db,'admin',outlines,delivery,snapshot)).rejects.toThrow();
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_territories').get()?.n).toBe(1);
    expect(native.prepare('SELECT COUNT(*) AS n FROM starter_population_batches').get()?.n).toBe(0);
  });
});
