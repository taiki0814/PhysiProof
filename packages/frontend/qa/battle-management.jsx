// All API requests are intercepted in memory. No real accounts, GPS or DB writes.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { teamBattleSummarySchema } from '@my-app/shared';
import { TeamBattlesPanel } from '../src/components/TeamBattlesPanel';
import '../src/index.css';

const userId = '11111111-1111-4111-8111-111111111111';
const host = { id: '22222222-2222-4222-8222-222222222222', name: '架空の主催チーム・長いチーム名で折り返しを確認', owner_id: userId };
const opponent = { id: '33333333-3333-4333-8333-333333333333', name: '架空の相手チーム', owner_id: userId };
const battleId = '44444444-4444-4444-8444-444444444444';
const pendingId = '55555555-5555-4555-8555-555555555555';
let scenario = 'host', failures = '', canManage = true, held = false, release = null;
let requests = [], members = [], battle;
let renderFixture = () => {};
let fixtureVersion = 0;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
function reset(next = 'host') {
  scenario = next; failures = ''; canManage = true; held = false; release = null; requests = [];
  members = [
    { user_id: pendingId, name: '架空の新規メンバー・長い名前ABCDEFGHIJKLMNOPQRSTUVWXYZ', participation_status: 'pending', admitted_at: null },
    { user_id: '66666666-6666-4666-8666-666666666666', name: '架空の承認済みメンバー', participation_status: 'active', admitted_at: '2026-12-01T12:00:00Z' },
    { user_id: '77777777-7777-4777-8777-777777777777', name: '架空の拒否済みメンバー', participation_status: 'rejected', admitted_at: null },
  ];
  const participant = (team, role) => ({ team_id: team.id, team_name: team.name, role, invitation_status: 'accepted', distance_m: 1200, distance_points: 1.2, territory_delta_sqm: 1000, territory_points: 1, holding_points: .4, score: 2.6 });
  battle = {
    ...teamBattleSummarySchema.parse({ id: battleId, starts_at: '2026-12-01T00:00:00Z', ends_at: '2026-12-05T00:00:00Z', display_status: next === 'scheduled' ? 'scheduled' : 'active', can_cancel: false, can_delete_history: false, distance_points_per_km: 1, territory_points_per_1000_sqm: 1, scoring_version: 2, map_rules_version: 1, map_mode: 'shared', participants: [participant(host, 'host'), participant(opponent, 'opponent')] }),
    can_finish: true, can_manage_late_members: true, planned_ends_at: null, ended_early_at: null,
  };
  if (next === 'legacy') { delete battle.can_finish; delete battle.can_manage_late_members; }
  if (next === 'completed') Object.assign(battle, { display_status: 'completed', ends_at: '2026-12-02T03:00:00Z', ended_early_at: '2026-12-02T03:00:00Z', planned_ends_at: '2026-12-05T00:00:00Z', can_finish: false, can_manage_late_members: false });
}
reset();

const originalFetch = window.fetch.bind(window);
window.fetch = async (input, options = {}) => {
  const request = input instanceof Request ? input : null;
  const url = new URL(request?.url || String(input), location.origin);
  const method = options.method || request?.method || 'GET';
  // Never fall through to a backend, even when VITE_API_URL points elsewhere.
  if (!url.pathname.startsWith('/api/')) return originalFetch(input, options);
  const body = options.body ? JSON.parse(options.body) : null;
  requests.push({ path: url.pathname, method, body });
  if (method === 'POST' && held) await new Promise(resolve => { release = resolve; });
  if (url.pathname === '/api/teams/battles') {
    if (method === 'POST') return json({ success: true });
    if (failures === 'summary') return json({ error: '合成データ：確定得点の読み込み失敗' }, 503);
    return json({ success: true, battles: [battle] });
  }
  if (url.pathname === `/api/teams/battles/${battleId}/finish`) {
    if (failures === 'finish') return json({ error: '合成データ：終了権限が変更されました' }, 403);
    Object.assign(battle, { display_status: 'completed', planned_ends_at: battle.ends_at, ends_at: '2026-12-02T03:00:00Z', ended_early_at: '2026-12-02T03:00:00Z', can_finish: false, can_manage_late_members: false });
    return json({ success: true });
  }
  if (url.pathname === `/api/teams/battles/${battleId}/members`) {
    if (failures === 'members') return json({ error: '合成データ：メンバーの通信失敗' }, 503);
    if (method === 'POST') {
      if (failures === 'decision') return json({ error: '合成データ：参加を保存できませんでした' }, 403);
      const member = members.find(member => member.user_id === body.user_id);
      Object.assign(member, { participation_status: body.decision === 'accept' ? 'active' : 'rejected', admitted_at: body.decision === 'accept' ? '2026-12-02T02:00:00Z' : null });
      return json({ success: true });
    }
    return json({ success: true, can_manage: canManage, members });
  }
  return json({ error: '合成データQAで許可していないAPIです' }, 503);
};
Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition() { throw new Error('このQAはGPSを使用しません'); } } });
window.confirm = () => { throw new Error('このQAではネイティブ確認ダイアログを使用しません'); };

const waitFor = async (test, label) => {
  for (let i = 0; i < 150; i++) { if (test()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
  throw new Error(label);
};
const panel = () => document.querySelector('.pp-team-battles');
const button = text => [...panel().querySelectorAll('button')].find(button => button.textContent === text);
const choose = async next => { reset(next); const version = renderFixture(); await waitFor(() => document.querySelector('[data-qa-viewport]')?.dataset.version === String(version) && !!panel()?.querySelector('article'), `${next}の描画`); };
const openMembers = async () => { button('途中参加メンバーを管理').click(); await waitFor(() => panel().textContent.includes('表示中の承認待ち'), 'メンバー一覧'); };
const check = (condition, label) => { if (!condition) throw new Error(label); };

async function runChecks() {
  const passed = [];
  const step = async (name, run) => { try { await run(); passed.push(name); } catch (e) { throw new Error(`${name}: ${e.message}`); } };
  await step('主催の途中終了は2段階・キャンセルはPOSTしない', async () => {
    await choose('host'); button('対戦を途中終了する').click();
    await waitFor(() => !!button('終了せず戻る'), '終了確認');
    check(requests.every(request => request.method === 'GET'), '確認前にPOSTされた');
    button('終了せず戻る').click(); await waitFor(() => !!button('対戦を途中終了する'), 'キャンセル');
    check(!requests.some(request => request.path.endsWith('/finish')), 'キャンセルで終了した');
  });
  await step('主催だけ途中終了可能・各チームリーダーは開始待ちでも管理可能', async () => {
    for (const next of ['opponent', 'scheduled']) {
      await choose(next); check(!button('対戦を途中終了する'), `${next}に終了操作が表示された`);
      check(!!button('途中参加メンバーを管理'), `${next}に管理操作がない`);
    }
    for (const next of ['member', 'legacy', 'completed']) {
      await choose(next); check(!button('対戦を途中終了する') && !button('途中参加メンバーを管理'), `${next}に権限操作が表示された`);
    }
  });
  await step('GET権限falseでは承認・拒否を表示しない', async () => {
    await choose('host'); canManage = false; await openMembers();
    check(!button('参加を承認') && !button('参加を拒否'), 'GET権限を無視した');
  });
  await step('承認のJSON・二重送信防止・再取得・参加承認日時', async () => {
    await choose('host'); await openMembers(); held = true;
    const accept = button('参加を承認'); accept.click(); accept.click();
    await waitFor(() => !!release, '承認の保留');
    check(button('対戦を途中終了する').disabled, '承認中に対戦終了できる');
    check(requests.filter(request => request.method === 'POST').length === 1, '承認が二重送信された');
    held = false; release(); await waitFor(() => panel().textContent.includes('参加を承認しました'), '承認結果');
    await waitFor(() => !button('参加を承認'), '承認後の再取得');
    const post = requests.find(request => request.method === 'POST');
    check(post.body.user_id === pendingId && post.body.decision === 'accept', '承認JSON');
    check(panel().textContent.includes('参加承認：'), '承認日時');
  });
  await step('拒否のJSON・通常活動を妨げない案内', async () => {
    await choose('host'); await openMembers(); button('参加を拒否').click();
    await waitFor(() => panel().textContent.includes('参加を拒否しました'), '拒否結果');
    check(requests.find(request => request.method === 'POST').body.decision === 'reject', '拒否JSON');
    check(panel().textContent.includes('通常の個人・チーム活動には影響しません'), '通常活動の説明');
  });
  await step('メンバー通信失敗と判断失敗から再読み込みできる', async () => {
    await choose('host'); failures = 'members'; button('途中参加メンバーを管理').click();
    await waitFor(() => panel().textContent.includes('メンバーの通信失敗'), 'GET失敗');
    failures = ''; button('メンバーを再読み込み').click(); await waitFor(() => !!button('参加を承認'), 'GET再試行');
    failures = 'decision'; button('参加を承認').click(); await waitFor(() => panel().textContent.includes('参加を保存できませんでした'), 'POST失敗');
    check(!button('参加を承認'), '権限を再確認せず再送できる');
    failures = ''; button('メンバーを再読み込み').click(); await waitFor(() => !!button('参加を承認'), 'POST再試行');
  });
  await step('途中終了のエラー・再試行・JSONなし・確定表示と元の予定', async () => {
    await choose('host'); failures = 'finish'; button('対戦を途中終了する').click(); await waitFor(() => !!button('終了して得点を確定'), '終了確認');
    button('終了して得点を確定').click(); await waitFor(() => panel().textContent.includes('終了権限が変更されました'), '終了エラー');
    failures = ''; held = true; const finish = button('終了して得点を確定'); finish.click(); finish.click();
    await waitFor(() => !!release, '終了保留');
    check(requests.filter(request => request.path.endsWith('/finish')).length === 2, '終了が二重送信された');
    check(requests.filter(request => request.path.endsWith('/finish')).every(request => request.body === null), '終了にJSONが送られた');
    held = false; release(); await waitFor(() => panel().textContent.includes('当初の終了予定'), '確定表示');
    check(panel().textContent.includes('確定合計') && !button('対戦を途中終了する'), '終了後も暫定・操作可能');
  });
  await step('終了成功・サマリー取得失敗でも再終了を送らない', async () => {
    await choose('host'); button('対戦を途中終了する').click(); await waitFor(() => !!button('終了して得点を確定'), '終了確認');
    failures = 'summary'; button('終了して得点を確定').click(); await waitFor(() => panel().textContent.includes('対戦は終了しました。確定得点を読み込めませんでした'), '取得失敗の案内');
    check(!button('対戦を途中終了する') && !panel().textContent.includes('確定合計'), '暫定スコアを確定に見せた');
    failures = ''; button('対戦情報を再読み込み').click(); await waitFor(() => panel().textContent.includes('当初の終了予定'), '確定再取得');
  });
  await step('既存の招待の入力エラーと成功フィードバックを維持', async () => {
    await choose('host'); panel().querySelector('form').requestSubmit();
    await waitFor(() => !!panel().querySelector('.pp-team-battle-feedback [role="alert"]'), '招待入力エラー');
    const checkboxes = [...panel().querySelectorAll('form input[type="checkbox"]')];
    checkboxes[0].click(); checkboxes[1].click(); panel().querySelector('form').requestSubmit();
    await waitFor(() => !!panel().querySelector('.pp-team-battle-success'), '招待成功');
  });
  await step('320/390px・長い名前・ボタンの最小44pxと横はみ出し', async () => {
    await choose('host'); await openMembers(); button('対戦を途中終了する').click();
    await waitFor(() => !!button('終了して得点を確定'), '終了確認');
    for (const width of [320, 390]) {
      document.querySelector('[data-qa-viewport]').style.width = `${width}px`;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const bounds = document.querySelector('[data-qa-viewport]').getBoundingClientRect();
      const elements = [...panel().querySelectorAll('*')].filter(element => element.getClientRects().length);
      check(elements.every(element => { const rect = element.getBoundingClientRect(); return rect.right <= bounds.right + 1 && rect.left >= bounds.left - 1; }), `${width}pxで横はみ出し`);
      check([...panel().querySelectorAll('.pp-battle-control')].every(element => element.getBoundingClientRect().height >= 44), `${width}pxのタップ領域`);
    }
  });
  return passed;
}

function Fixture() {
  const [version, setVersion] = useState(0), [report, setReport] = useState('未実行');
  renderFixture = () => { fixtureVersion += 1; setVersion(fixtureVersion); return fixtureVersion; };
  const currentTeam = scenario === 'opponent' ? opponent : host;
  return <main style={{ padding: 12, color: '#fff' }}>
    <aside style={{ padding: 12, border: '2px solid #dbac3c', marginBottom: 12 }}>合成データ専用。全APIはメモリー内で処理し、実DB・本番・GPSに接続しません。</aside>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {['host', 'opponent', 'scheduled', 'member', 'legacy', 'completed'].map(next => <button key={next} onClick={() => { reset(next); renderFixture(); }}>{next}</button>)}
      <button onClick={async () => { setReport('実行中'); try { const passed = await runChecks(); setReport(`PASS ${passed.length}\n${passed.join('\n')}`); } catch (e) { setReport(`FAIL: ${e.message}`); } }}>合成データQAを実行</button>
    </div>
    <pre role="status" data-qa-report style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{report}</pre>
    <div data-qa-viewport data-version={version} style={{ width: 390, maxWidth: '100%', boxSizing: 'border-box', padding: 12 }}>
      <TeamBattlesPanel key={version} currentUserId={scenario === 'member' ? 'ordinary-member' : userId} currentTeam={currentTeam} teams={[host, opponent]} />
    </div>
  </main>;
}
const root = createRoot(document.getElementById('root'));
root.render(<Fixture />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
