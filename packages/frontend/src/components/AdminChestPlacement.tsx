import { useEffect,useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { chestPlacementSettingsSchema,type ChestPlacementSettings } from '@my-app/shared';
import client from '../lib/hc';

export default function AdminChestPlacement(){
  const [ready,setReady]=useState(false),[feedback,setFeedback]=useState(''),[reload,setReload]=useState(0);
  const form=useForm<ChestPlacementSettings>({resolver:zodResolver(chestPlacementSettingsSchema)});
  useEffect(()=>{let active=true;void client.api.admin['chest-placement'].$get().then(async r=>{
    const data=await r.json();if(!r.ok)throw new Error('配置設定を取得できません。');
    if(active){form.reset(chestPlacementSettingsSchema.parse(data));setReady(true);setFeedback('');}
  }).catch(e=>{if(active)setFeedback(e.message);});return()=>{active=false;};},[reload]);
  return <section className="pp-chest-admin-form"><h3>宝箱の配置数</h3>
    <form onSubmit={form.handleSubmit(async values=>{
      setFeedback('');try{const r=await client.api.admin['chest-placement'].$put({json:values});const data=await r.json();
        if(!r.ok)throw new Error('error' in data?data.error:'保存できません。');form.reset(chestPlacementSettingsSchema.parse(data));setFeedback('配置数を保存しました。');
      }catch(e){setFeedback(e instanceof Error?e.message:'保存できません。');}
    })}><fieldset disabled={!ready||form.formState.isSubmitting}>
      <label>個人マップ・都道府県ごとの箱数（1〜128）<input type="number" min={1} max={128} {...form.register('personal_count',{valueAsNumber:true})}/></label>
      <label>チーム対戦・1対戦の箱数（1〜128）<input type="number" min={1} max={128} {...form.register('battle_count',{valueAsNumber:true})}/></label>
      <p>約8kmの地域ごとに分散抽選します。配置できる公開歩行路が少ない地域では設定数を下回ります。個人マップは今週分を補充し、減数は翌週から。進行・申込済みの対戦は変更しません。</p>
      {Object.keys(form.formState.errors).length>0&&<p role="alert">箱数は1〜128の整数にしてください。</p>}
      <button type="submit" className="pp-admin-primary">配置数を保存</button>
    </fieldset></form><button type="button" onClick={()=>setReload(v=>v+1)}>設定を再読み込み</button>
    {feedback&&<p role="status">{feedback}</p>}
  </section>;
}
