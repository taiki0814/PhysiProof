import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import DashboardNavigation from './DashboardNavigation';
import {dashboardMenuVisibility,DASHBOARD_MENUS} from '../lib/dashboardMenus';
const render=(visibility=dashboardMenuVisibility(),tracking=false,active:'home'|'uniform'='home')=>renderToStaticMarkup(<DashboardNavigation active={active} onChange={()=>{}} visibility={visibility} tracking={tracking}/>);
const mobile=(html:string)=>html.split('<nav class="pp-bottom-nav"')[1].split('</nav>')[0];
describe('adaptive destination availability',()=>{
  it('limits the default mobile bar to four core destinations and one labelled menu',()=>{
    const html=render(),bar=mobile(html);expect(bar.match(/<button /g)).toHaveLength(5);
    for(const name of ['ホーム','マップ','チーム','ランキング','その他のメニュー'])expect(bar).toContain(`aria-label="${name}"`);
    expect(html).toContain('aria-haspopup="dialog"');expect(html).toContain('aria-labelledby="pp-menu-title"');
    for(const menu of DASHBOARD_MENUS)expect(html).toContain(`<strong>${menu.label}</strong>`);
  });
  it.each(DASHBOARD_MENUS)('removes disabled $key from every destination list',menu=>{
    const html=render(dashboardMenuVisibility({[menu.setting]:'false'}));expect(html).not.toContain(`aria-label="${menu.label}"`);expect(html).not.toContain(`<strong>${menu.label}</strong>`);
  });
  it('keeps a secondary-only menu reachable and hides the overflow entry when no secondary menus exist',()=>{
    const none=Object.fromEntries(DASHBOARD_MENUS.map(t=>[t.key,false]));expect(mobile(render(none))).not.toContain('<button ');
    expect(mobile(render({...none,uniform:true}))).toContain('その他のメニュー');expect(render({...none,uniform:true})).toContain('<strong>ユニフォーム</strong>');
    expect(mobile(render({...none,home:true,map:true}))).not.toContain('その他のメニュー');
  });
  it('retains a visible recording state and identifies secondary selection',()=>{
    expect(mobile(render(undefined,true))).toContain('aria-label="マップ（計測中）"');expect(mobile(render(undefined,true))).toContain('計測中');
    const bar=mobile(render(undefined,false,'uniform'));expect(bar).toContain('class="pp-active" aria-label="その他のメニュー"');
  });
});
