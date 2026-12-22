import { useEffect, useState } from 'react';
import { chestInventorySchema,distanceRewardInventorySchema } from '@my-app/shared';
import client from '../lib/hc';

type Inventory = ReturnType<typeof chestInventorySchema.parse>;
const api = client.api['map-chests'];

export default function ChestTitlesSection({ onEquip }: { onEquip: (name: string | null) => void }) {
  const [inventory, setInventory] = useState<Inventory>();
  const [distance,setDistance]=useState<ReturnType<typeof distanceRewardInventorySchema.parse>>();
  const [refresh,setRefresh]=useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([api.rewards.$get(),api['distance-rewards'].$get()]).then(async ([response,distanceResponse]) => {
      if (!response.ok||!distanceResponse.ok) throw new Error('報酬の称号を取得できませんでした。');
      const data = chestInventorySchema.parse(await response.json()),dist=distanceRewardInventorySchema.parse(await distanceResponse.json());
      if (active) {
        setInventory(data);
        setDistance(dist);
        onEquip(dist.items.find(r=>r.id===dist.equipped_title)?.name??data.items.find(item => item.id === data.equipped_title)?.name ?? null);
      }
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [onEquip,refresh]);

  async function equip(id: string | null,fromDistance=false) {
    setBusy(true);
    setError('');
    try {
      const response = fromDistance?await api['distance-title'].$put({json:{reward_id:id}}):await api.title.$put({ json: { reward_id: id } });
      if (!response.ok) throw new Error('称号を変更できませんでした。');
      setInventory(value => value && { ...value, equipped_title: fromDistance?null:id });
      setDistance(value=>value&&{...value,equipped_title:fromDistance?id:null});
      onEquip((fromDistance?distance?.items:inventory?.items)?.find(item => item.id === id)?.name ?? null);
    } catch (error) { setError(error instanceof Error ? error.message : '称号を変更できませんでした。'); }
    finally { setBusy(false); }
  }

  const titles = inventory?.items.filter(item => item.kind === 'title') ?? [];
  const distanceTitles=distance?.items.filter(r=>r.kind==='title')??[];
  if (!titles.length&&!distanceTitles.length && !error) return null;
  return <section className="pp-courses" aria-label="宝箱・距離の称号">
    <h3>宝箱・距離の称号</h3>
    {error && <p role="alert">{error}<button type="button" onClick={()=>{setError('');setRefresh(n=>n+1);}}>再読み込み</button></p>}
    {distanceTitles.length>0&&<div className="pp-course-rewards">{distanceTitles.map(title=><article key={title.id}>
      <strong>{title.name}</strong><span>累計 {(title.required_distance_m/1000).toLocaleString('ja-JP')} km · {title.unlocked_at?'獲得済み':'未獲得'}</span>
      {title.unlocked_at&&(title.retired||title.changed)&&<small>獲得時の内容を保持</small>}
      <button type="button" disabled={busy||!title.unlocked_at} onClick={()=>void equip(distance?.equipped_title===title.id?null:title.id,true)}>{distance?.equipped_title===title.id?'装備を外す':'装備する'}</button>
    </article>)}</div>}
    {titles.length > 0 && <div className="pp-course-rewards">
      {titles.map(title => <article key={title.id}>
        <strong>{title.name}</strong>
        <button type="button" disabled={busy} onClick={() => void equip(inventory?.equipped_title === title.id ? null : title.id)}>
          {inventory?.equipped_title === title.id ? '装備を外す' : '装備する'}
        </button>
      </article>)}
    </div>}
  </section>;
}
