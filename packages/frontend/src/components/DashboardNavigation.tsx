import {useEffect,useRef,useState} from 'react';
import {DASHBOARD_MENUS,type DashboardTab} from '../lib/dashboardMenus';
import AppIcon from './AppIcon';

const mainKeys=['home','map','team','ranking'];
const descriptions:Record<string,string>={home:'走行をはじめる・自分の記録',map:'領域と宝箱・ランニング計測',team:'メンバー・チーム対戦',ranking:'個人とチームの順位',trends:'走行の傾向・場所別の統計',uniform:'色・柄・エンブレムを編集',friends:'フレンドの追加・プロフィール',meal:'食事を記録・解析'};
export default function DashboardNavigation({active,onChange,visibility,tracking=false}:{active:DashboardTab;onChange:(tab:DashboardTab)=>void;visibility:Record<string,boolean>;tracking?:boolean}){
  const [open,setOpen]=useState(false),dialog=useRef<HTMLDialogElement>(null),more=useRef<HTMLButtonElement>(null);
  const visible=DASHBOARD_MENUS.filter(t=>visibility[t.key]!==false),main=visible.filter(t=>mainKeys.includes(t.key)),others=visible.filter(t=>!mainKeys.includes(t.key));
  useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal();if(!open&&dialog.current?.open)dialog.current.close();},[open]);
  const choose=(tab:DashboardTab)=>{onChange(tab);setOpen(false);};
  const buttons=(items:typeof visible)=>items.map(t=><button type="button" key={t.key} className={`${active===t.key?'pp-active pp-tab-active':''}${t.key==='map'&&tracking?' pp-tracking':''}`} aria-current={active===t.key?'page':undefined} aria-label={t.key==='map'&&tracking?'マップ（計測中）':t.label} onClick={()=>choose(t.key)}><span className="pp-nav-icon"><AppIcon name={t.icon} size={21}/>{t.key==='map'&&tracking&&<span className="pp-tracking-dot"/>}</span><span className="pp-nav-label">{t.key==='map'&&tracking?'計測中':t.label}</span></button>);
  return <>
    <nav className="pp-desktop-tabs pp-wide-navigation" aria-label="メインメニュー">{buttons(visible)}</nav>
    <nav className="pp-bottom-nav" aria-label="メインメニュー">{buttons(main)}{others.length>0&&<button type="button" ref={more} className={others.some(t=>t.key===active)?'pp-active':''} aria-label="その他のメニュー" aria-expanded={open} aria-haspopup="dialog" onClick={()=>setOpen(true)}><span className="pp-nav-icon"><AppIcon name="menu" size={21}/></span><span className="pp-nav-label">メニュー</span></button>}</nav>
    <dialog className="pp-menu-dialog" ref={dialog} aria-labelledby="pp-menu-title" onCancel={()=>setOpen(false)} onClose={()=>{setOpen(false);more.current?.focus();}} onClick={e=>{if(e.target===dialog.current){const r=dialog.current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)setOpen(false);}}}>
      <header><div><h2 id="pp-menu-title">メニュー</h2><p>やりたいことから選べます</p></div><button type="button" className="pp-icon-button" aria-label="メニューを閉じる" onClick={()=>setOpen(false)}><AppIcon name="close"/></button></header>
      <div className="pp-menu-grid">{visible.map(t=><button key={t.key} type="button" aria-current={active===t.key?'page':undefined} onClick={()=>choose(t.key)}><AppIcon name={t.icon} size={23}/><span><strong>{t.label}</strong><small>{descriptions[t.key]}</small></span><AppIcon name="chevron" size={17}/></button>)}</div>
    </dialog>
  </>;
}
