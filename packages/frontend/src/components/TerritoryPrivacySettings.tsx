import {useEffect,useRef,useState} from 'react';
import client from '../lib/hc';
import './TerritoryPrivacySettings.css';

type Settings = { worldwide:boolean; shared_with:string[]; blocked:string[]; revision:number; people:Person[] };
type Person = { id:string; name:string; login_id:string };

export default function TerritoryPrivacySettings({open,onClose}:{open:boolean;onClose:()=>void}) {
  const [settings,setSettings]=useState<Settings|null>(null);
  const [query,setQuery]=useState('');
  const [matches,setMatches]=useState<Person[]>([]);
  const [names,setNames]=useState<Record<string,string>>({});
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [reload,setReload]=useState(0);

  useEffect(()=>{
    const controller=new AbortController();
    void client.api['territory-privacy'].$get({}, {init:{signal:controller.signal}}).then(async response=>{
      if(!response.ok)throw new Error();
      const data=await response.json();
      if(!controller.signal.aborted)setSettings(data as Settings);
    }).catch(()=>{if(!controller.signal.aborted)setError('公開設定を取得できませんでした。');});
    return ()=>controller.abort();
  },[reload]);

  const first=settings?.revision===0;
  const visible=first||open;
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const element=dialog.current;
    if(visible&&element&&!element.open)element.showModal();
  },[visible]);
  if(!first&&!open)return null;

  async function search(event:React.FormEvent) {
    event.preventDefault();
    const term=query.trim();
    setMatches([]);
    if(!term)return;
    setBusy(true);setError('');
    try{
      const response=await client.api.friends.search.$get({query:{q:term}});
      const data=await response.json();
      if(!response.ok||!('users' in data))throw new Error();
      const people=data.users as Person[];
      setMatches(people);
      setNames(previous=>({...previous,...Object.fromEntries(people.map(person=>[person.id,person.name+' (@'+person.login_id+')']))}));
    }catch{setError('相手を検索できませんでした。');}
    finally{setBusy(false);}
  }

  async function save(worldwide:boolean) {
    if(!settings||busy)return;
    setBusy(true);setError('');
    try{
      const {blocked,shared_with,revision}=settings;
      const response=await client.api['territory-privacy'].$put({json:{blocked,shared_with,revision,worldwide}});
      const data=await response.json();
      if(!response.ok)throw new Error('error' in data && typeof data.error==='string'?data.error:'公開設定を保存できませんでした。');
      setSettings(data as Settings);
      window.dispatchEvent(new Event('foope-territory-privacy-changed'));
      onClose();
    }catch(e){setError(e instanceof Error ? e.message : '公開設定を保存できませんでした。');}
    finally{setBusy(false);}
  }

  function choose(id:string,type:'shared_with'|'blocked') {
    const person=matches.find(match=>match.id===id);
    setSettings(value=>value&&{
      ...value,people:person&&!value.people.some(p=>p.id===id)?[...value.people,person]:value.people,[type]:[...new Set([...value[type],id])],
      ...(type==='blocked'?{shared_with:value.shared_with.filter(other=>other!==id)}:{}),
    });
  }

  return <dialog ref={dialog} onCancel={e=>e.preventDefault()} aria-labelledby="territory-privacy-title" className="pp-territory-privacy-dialog">
      <h2 id="territory-privacy-title">支配領域の公開設定</h2>
      <p>保存した領域から、生活圏や行動が推測されることがあります。全体公開に同意すると、同意した利用者同士で領域を表示します。</p>
      <p>限定共有を選ぶと、自分と選んだ相手にだけ表示します。ブロック中はお互いの個人領域を表示しません。すでに保存された画像や、対戦マップのチーム領域などから位置を推測される可能性があります。</p>
      <p>位置情報の利用許可と領域の全体公開は別の設定です。全体公開を選ばなくても走行と領域の獲得ができ、後から変更できます。</p>
      {settings ? <>
        {!first && <>
          <label><input type="checkbox" checked={settings.worldwide} onChange={e=>setSettings({...settings,worldwide:e.target.checked})}/> 同意した利用者同士で全体公開する</label>
          <form onSubmit={search}>
            <label>共有・ブロック相手を検索<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="名前またはログインID" maxLength={80}/></label>
            <button type="submit" disabled={busy||!query.trim()}>検索</button>
          </form>
          {matches.map(person=><div key={person.id} className="pp-territory-privacy-row">
            <span>{person.name} (@{person.login_id})</span>
            <button type="button" disabled={busy||settings.worldwide||settings.shared_with.length>=50||settings.blocked.includes(person.id)||settings.shared_with.includes(person.id)} onClick={()=>choose(person.id,'shared_with')}>共有に追加</button>
            <button type="button" disabled={busy||settings.blocked.length>=50||settings.blocked.includes(person.id)} onClick={()=>choose(person.id,'blocked')}>ブロック</button>
          </div>)}
          {(['shared_with','blocked'] as const).map(type=><div key={type}>
            <h3>{type==='shared_with'?'限定共有の相手':'ブロック中'}</h3>
            {type==='shared_with' && settings.worldwide && <p>この一覧は限定共有に切り替えたときに使います。</p>}
            {settings[type].length===0 && <p>設定なし</p>}
            {settings[type].map(id=><div key={id} className="pp-territory-privacy-row"><span>{names[id]??settings.people.find(person=>person.id===id)?.name??'削除済みの利用者'}</span>
              <button type="button" disabled={busy} onClick={()=>setSettings({...settings,[type]:settings[type].filter(value=>value!==id)})}>{type==='shared_with'?'共有を外す':'解除'}</button>
            </div>)}
          </div>)}
        </>}
        <div className="pp-territory-privacy-row">
          {first ? <>
            <button type="button" disabled={busy} onClick={()=>void save(false)}>全体公開しない</button>
            <button type="button" disabled={busy} onClick={()=>void save(true)}>同意して全体公開</button>
          </> : <button type="button" disabled={busy} onClick={()=>void save(settings.worldwide)}>設定を保存</button>}
        </div>
      </> : <button type="button" onClick={()=>{setError('');setReload(n=>n+1);}}>読み込み直す</button>}
      {error && <p role="alert">{error}</p>}
      {!first && <button type="button" disabled={busy} onClick={()=>{onClose();setMatches([]);setQuery('');setReload(n=>n+1);}}>閉じる</button>}
  </dialog>;
}
