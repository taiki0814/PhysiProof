import React from 'react';
import type { TeamBattleSummary } from '@my-app/shared';
import InfoHint from './InfoHint';

/** Rule help stays collapsed by default; each topic is accessible by tap/keyboard. */
export default function BattleRulesHelp({ battle }: { battle?: TeamBattleSummary }) {
  const multiplier = battle?.spot_holding_multiplier ?? 1.2;
  return <details style={{ textAlign: 'left', color: '#c3ccd8', fontSize: '.78rem', border: '1px solid rgba(66,223,229,.18)', borderRadius: 10, padding: '.65rem .8rem' }}>
    <summary style={{ cursor: 'pointer', color: '#42dfe5', fontWeight: 700 }}>対戦の遊び方・得点ルール</summary>
    <div style={{ display: 'grid', gap: '.7rem', marginTop: '.8rem' }}>
      <div>{battle?`宝箱 ${battle.chest_rules?.count??0}箱`:'宝箱・バフ'}
        <InfoHint label="対戦の宝箱・バフ" text="管理者だけが箱数・バフの種類・保持点の増加率（最大20%）・効果時間（最大30分）を設定します。主催リーダーはランダム配置の有無と採用するバフを選び、申し込み後は固定です。出発前に1箱選んでオンラインで囲み、走行を終了すると装飾報酬を獲得。チームごと・箱ごとに初回のみ、面積ランクと合う採用バフを抽選し即時発動。同じランクのバフがなければ装飾報酬のみです。保持点だけが増え、距離・最終領域点・過去の保持点は変わりません。複数バフとスポットが重なる部分は強い方だけを適用し、効果時間と対戦終了で止まります。元から持っていた領域と対戦外チームは対象外です。"/>
        {!!battle?.chest_rules?.buffs.length&&<ul>{battle.chest_rules.buffs.map(item=><li key={item.id}>{item.name}：{item.tier==='small'?'小':item.tier==='medium'?'中':'大'}・保持+{item.buff?.boost_percent}%・{item.buff?.duration_minutes}分</li>)}</ul>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>途中終了と得点確定
        <InfoHint label="途中終了と締め切り" text="対戦中は主催チームの現リーダーが、確認画面から全参加チームの対戦を途中終了できます。締め切りはサーバーが確定した終了時刻です。終了時点で確定済みの走行・領域・保持得点を集計。計測中の未確定走行は後から加算しないため、走行を完了・保存してから終了してください。スポット得点も最終精算し、以後は固定します。保持得点の換算率は当初の予定期間を基準にします。オフライン記録の後送や終了後に保存した領域はさかのぼって対戦得点に追加できません。通常の個人・チーム活動には影響しません。" /></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>新規メンバーの途中参加
        <InfoHint label="途中参加の承認" text="承認済みの開始待ち・対戦中の対戦では、各チームの現リーダーが自チームの新規メンバーの参加を承認・拒否できます。承認後に開始した走行から対戦に参加できます。承認前の走行やスポット獲得に、距離得点・初回ボーナスはさかのぼって付きません。通常の個人・チーム活動には影響しません。共有型では通常のチーム領域の変化や対戦外チームの干渉が従来どおり反映されます。" /></div>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>領域の有効期限<InfoHint label="対戦領域の有効期限" text={`${battle?.territory_lifetime_hours!=null?`この対戦は取得から${battle.territory_lifetime_hours}時間で失効します。`:'専用型では申込時に消滅時間を数字で指定できます。空欄の対戦・旧対戦・共有型は期限なしです。'}再取得した部分だけ期限を更新し、つながった別の場所までは延長しません。期限切れ後の保持・バフと支配は止まりますが、獲得済みの保持得点・距離・スポット初回得点は残ります。奪われた古い領域は復活しません。終了時の得点は有効期限も考慮して確定し、その後は変わりません。通常マップや個人実績は消えません。`}/></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>マップの違い
        <InfoHint label="対戦マップ" text="専用型は対戦ごとに空の領域から開始。個人・通常チーム・別の対戦は干渉しません。共有型は通常のチーム領域を使うため、対戦外チームの奪取も領域得点に影響します。個人領域は常に独立。形式と配置は申込時に固定されます。" /></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>走行と勝敗
        <InfoHint label="走行・得点" text="マップで対戦を選択してから、オンラインでチーム走行を開始してください。開始・終了が対戦期間内の走行だけが、選んだ1対戦の距離得点になります。領域はサーバーへの保存完了が終了時刻より前であることが必要です。共有型では通常チーム走行による領域変更も反映されます。合計は距離＋終了時の領域純増減＋保持＋スポット。領域減少はマイナス、保持は純増が0以下だと停止。個人距離・走行開始時のチーム貢献にも記録されます。人数差の補正はありません。" /></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>スポットと保持バフ
        <InfoHint label="スポットの効果" text={`効果は対戦中のみです。スポットの中心を領域の内側に入れて保存すると、そのスポットを持つ「つながった領域」の保持得点だけが${multiplier}倍になります。離れた領域には効果なし。同じ領域の複数スポットで倍率は重ね掛けしません。共有型の古い領域は、つなげてもバフ対象外。増えた領域のバフ面積はチーム全体の純増面積までです。奪取・分断で効果は切り替わり、獲得済みの保持得点は残ります。対戦外チームはバフもボーナスも得られません。`} /></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>初回ボーナス・配点
        <InfoHint label="配点" text={`各チームが各スポットを初めて獲得したときだけ、100m走行分の距離得点を追加します。同じスポットの取り返しでは増えませんが、別のスポットを取れば加点されます。保持得点は面積×実際の保持時間を全対戦時間で割って換算。${battle ? `この対戦は1km=${battle.distance_points_per_km}pt、領域1,000m²=${battle.territory_points_per_1000_sqm}pt、1,000m²を全期間保持=${battle.holding_points_per_1000_sqm_full_period}pt、スポット初回=${battle.spot_capture_points}pt。` : '具体的な係数は各対戦カードで確認できます。'}終了後は得点を固定します。既存の旧対戦ルールは変更しません。`} /></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>配置・安全な利用
        <InfoHint label="配置と安全" text={`${battle?.spot_scope === 'radius' ? 'この旧対戦では指定中心の周辺に配置します。' : '申込リーダーの現在地の都道府県全域に、公開歩行路を確認できたスポットを配置します。県境の外や確認できない場所には配置しません。'}ランダムにずらした約800m間隔を基本に、候補が多い県は間隔を広げて最大512個に調整します。通行路の分布により個数・間隔は変わります。領域の広さや距離に上限を設けるものではありません。配置する県とスポットは申込時に固定され、県外へ移動しても再配置されません。全チームで同じ配置を使います。県外での走行・領域取得は従来どおり可能です。申込後の対戦マップで配置を確認してから承認してください。地図は実際の通行可否や安全を保証しません。私有地・車道などへ入らず、交通ルールと現地の案内を優先し、走行中は画面を操作しないでください。オフライン記録の後送はできません。`} /></div>
    </div>
  </details>;
}
