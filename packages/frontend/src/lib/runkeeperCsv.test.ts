import {describe,it,expect} from 'vitest';
import {importRunkeeperCsv,RUNKEEPER_CSV_MAX_BYTES} from './runkeeperCsv';
const options={now:Date.parse('2026-12-03T00:00:00Z'),offsetMinutes:540,distanceUnit:'km' as const};
const csv=(row='2026-12-01 08:00:00,Running,5,00:30:00',head='Date,Type,Distance (km),Duration')=>head+'\r\n'+row+'\r\n';
describe('Runkeeper CSV reference-only parser',()=>{
  it('reads BOM, quoted fields/newlines, timezone and only sends minimal fields',async()=>{
    const result=await importRunkeeperCsv('\uFEFF'+csv('2026-12-01 08:00:00,Running,5,00:30:00,"private note\nprivate location"','Date,Type,Distance (km),Duration,Notes'),options);
    expect(result.records[0]).toEqual({record_id:expect.stringMatching(/^csv_[a-f0-9]{64}$/),source_id:'file.runkeeper',started_at_ms:Date.parse('2026-11-30T23:00:00Z'),ended_at_ms:Date.parse('2026-11-30T23:30:00Z'),distance_m:5000});
    expect(JSON.stringify(result)).not.toContain('private');
  });
  it('deduplicates stable content across files/reimports',async()=>{const a=await importRunkeeperCsv(csv()+csv().split('\r\n')[1],options),b=await importRunkeeperCsv(csv(),options);expect(a.records).toEqual(b.records);expect(a.duplicates).toBe(1);});
  it('converts miles from explicit headers and accepts elapsed minutes',async()=>{const value=await importRunkeeperCsv(csv('2026-12-01T08:00:00Z,Running,1,90:00','Date,Type,Distance (mi),Duration'),options);expect(value.records[0].distance_m).toBe(1609.344);expect(value.records[0].started_at_ms).toBe(Date.parse('2026-12-01T08:00:00Z'));});
  it('uses selected units only when header has no unit',async()=>expect((await importRunkeeperCsv(csv(undefined,'Date,Type,Distance,Duration'),{...options,distanceUnit:'mi'})).records[0].distance_m).toBe(8046.72));
  it('skips non-running, expired and not-yet-completed records',async()=>{const result=await importRunkeeperCsv(csv('2026-12-01 08:00:00,Walking,5,00:30:00\n2026-10-01 08:00:00,Running,5,00:30:00\n2026-12-03T00:00:00Z,Running,5,00:30:00'),options);expect(result.records).toEqual([]);expect(result.skipped).toBe(3);});
  it.each(['2026-11-31 08:00:00,Running,5,00:30:00','2026-12-01 25:00:00,Running,5,00:30:00','2026-12-01 08:00:00,Running,-5,00:30:00','2026-12-01 08:00:00,Running,NaN,00:30:00','2026-12-01 08:00:00,Running,5,00:60:00','2026-12-01 08:00:00,Running,5,00:30:00,extra'])('rejects malformed rows without partial success: %s',async row=>await expect(importRunkeeperCsv(csv(row),options)).rejects.toThrow());
  it('rejects unterminated quotes, missing headers and oversized input',async()=>{await expect(importRunkeeperCsv(csv('"never closed'),options)).rejects.toThrow('引用符');await expect(importRunkeeperCsv('Date,Type\n',options)).rejects.toThrow('見出し');await expect(importRunkeeperCsv('x'.repeat(RUNKEEPER_CSV_MAX_BYTES+1),options)).rejects.toThrow('2MB');});
  it('rejects too many records without returning the first500',async()=>{const body=Array.from({length:501},(_,i)=>`${new Date(options.now-3600000-i*60000).toISOString()},Running,5,00:00:10`).join('\n');await expect(importRunkeeperCsv(csv(body),options)).rejects.toThrow('500');});
});
