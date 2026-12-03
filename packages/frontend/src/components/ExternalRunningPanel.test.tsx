import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import ExternalRunningPanel,{ExternalSourceCards} from './ExternalRunningPanel';
describe('external reference mileage presentation',()=>{
  it('labels separate totals/windows and does not offer browser native reads or combine mileage',()=>{
    const html=renderToStaticMarkup(<ExternalRunningPanel userId="fixture" appDistanceM={12345}/>);
    expect(html).toContain('12.35');expect(html).toContain('アプリ計測');expect(html).toContain('外部連携 · 参考記録');expect(html).toContain('直近30日');
    expect(html).toContain('合算しません');expect(html).toContain('Android 14');expect(html).toContain('WebでもRunkeeper CSV');
    expect(html).not.toContain('type="checkbox"');expect(html).not.toContain('同意してHealth Connectを連携');
  });
  it('labels every app and method with separate colors and excludes overlapping duplicates from totals',()=>{
    const record={record_id:'a',source_id:'com.nike.plusgps',started_at_ms:1000,ended_at_ms:2000,distance_m:5000};
    const html=renderToStaticMarkup(<ExternalSourceCards records={[record,{...record,source_id:'com.garmin.android.apps.connectmobile',distance_m:4900},{...record,source_id:'file.runkeeper',record_id:'c',started_at_ms:3000,ended_at_ms:4000,distance_m:3000}]}/>);
    expect(html).toContain('Nike Run Club');expect(html).toContain('Runkeeper');expect(html).toContain('Garmin Connect');expect(html).toContain('#ffad65');expect(html).toContain('#63d8ec');expect(html).toContain('CSV取り込み');expect(html).toContain('5.00 km');expect(html).toContain('0.00 km');expect(html).not.toContain('4.90 km');
  });
  it('keeps reference imports out of every competitive and progress metric and has non-color source labels',()=>{
    const source=readFileSync(new URL('./ExternalRunningPanel.tsx',import.meta.url),'utf8');
    for(const label of ['対戦得点','チーム貢献','領域','周回','ミッション','ランキング','距離称号'])expect(source).toContain(label);
    expect(source).toContain('pp-external-badge');expect(source).toContain("token.current!==localStorage.getItem('physiproof_access_token')");
    expect(source).not.toContain('client.api.running.sessions');expect(source).not.toContain('localStorage.setItem');
    const css=readFileSync(new URL('./ExternalRunningPanel.css',import.meta.url),'utf8');expect(css).toContain('minmax(0,1fr)');expect(css).toContain('min-height:44px');expect(css).toContain('grid-template-columns:20px minmax(0,1fr)');
  });
});
