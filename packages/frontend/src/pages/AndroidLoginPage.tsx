import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { androidAuthRequestSchema, androidAuthApproveSchema } from '@my-app/shared';
import client from '../lib/hc';
import { androidRequestId } from '../lib/androidApp';
import { readGoogleResponse } from '../lib/googleIdentity';
import '../components/GoogleAuth.css';

export default function AndroidLoginPage() {
  const [params] = useSearchParams();
  const id = androidRequestId(params.get('request'));
  const [ready, setReady] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [sessionChanged, setSessionChanged] = useState(false);
  const [sessionSnapshot] = useState(() => localStorage.getItem('physiproof_access_token'));
  const generation = useRef(0);
  const approving = useRef<number | null>(null);
  let name = '';
  try { name = String(JSON.parse(localStorage.getItem('physiproof_user') || '{}').name || ''); } catch { /* Display only. The server authenticates the approving account. */ }
  const signedIn = !!localStorage.getItem('physiproof_access_token');

  useEffect(() => {
    const checkSession = () => {
      if (localStorage.getItem('physiproof_access_token') !== sessionSnapshot) {
        generation.current++;
        setSessionChanged(true); setReady(false); setCode('');
        setBusy(false);
        setError('別の画面でログイン状態が変わりました。再読み込みしてアカウントを確認してください。');
      }
    };
    window.addEventListener('storage', checkSession);
    window.addEventListener('focus', checkSession);
    return () => { window.removeEventListener('storage', checkSession); window.removeEventListener('focus', checkSession); };
  }, [sessionSnapshot]);

  useEffect(() => {
    const current = ++generation.current;
    setReady(false); setError(null); setDone(false); setCode(''); setBusy(false);
    if (!id) { setError('ログインの依頼を確認できません。foopeアプリからやり直してください。'); return; }
    void (async () => {
      try {
        androidAuthRequestSchema.parse(await readGoogleResponse(await client.api.auth.android[':request_id'].$get({ param: { request_id: id } })));
        if (generation.current === current) setReady(true);
      } catch (cause) {
        if (generation.current === current) setError(cause instanceof Error && cause.name !== 'ZodError' ? cause.message : 'ログインの依頼を確認できません。通信状態を確認し、foopeアプリからやり直してください。');
      }
    })();
    return () => { generation.current++; };
  }, [id]);

  const approve = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!id || busy || done || sessionChanged || approving.current === generation.current) return;
    if (!sessionSnapshot || localStorage.getItem('physiproof_access_token') !== sessionSnapshot) {
      setSessionChanged(true); setReady(false); setCode('');
      setError('ログイン状態が変わりました。再読み込みしてアカウントを確認してください。'); return;
    }
    const parsed = androidAuthApproveSchema.safeParse({ confirmation_code: code.replace(/[\s-]/g, '') });
    if (!parsed.success) { setError('アプリに表示された8桁の確認コードを入力してください。'); return; }
    const current = generation.current;
    approving.current = current;
    setBusy(true); setError(null);
    try {
      const result = await readGoogleResponse(await client.api.auth.android[':request_id'].approve.$post(
        { param: { request_id: id }, json: parsed.data }, { headers: { Authorization: 'Bearer ' + sessionSnapshot } },
      ));
      if (!result || typeof result !== 'object' || !('success' in result) || result.success !== true) throw new Error('ログインを許可できませんでした。アプリからやり直してください。');
      if (generation.current === current) { setDone(true); setCode(''); }
    } catch (cause) { if (generation.current === current) setError(cause instanceof Error ? cause.message : 'ログインを許可できませんでした。'); }
    finally {
      if (approving.current === current) approving.current = null;
      if (generation.current === current) setBusy(false);
    }
  };

  return <main className="android-auth__page">
    <section className="android-auth__card" aria-busy={busy}>
      <p className="android-auth__brand">foope</p>
      <h1>Androidアプリにログイン</h1>
      {done ? <>
        <p className="google-auth__success" role="status">ログインを許可しました。foopeアプリに戻ってください。</p>
        <a className="google-auth__primary android-auth__link" href="foope://auth/return">foopeアプリを開く</a>
        <p className="google-auth__note">開かない場合は、アプリ一覧からfoopeに切り替えてください。</p>
      </> : ready && signedIn ? <form onSubmit={event => { void approve(event); }}>
        <p className="google-auth__note"><strong>{name || '現在のアカウント'}</strong>で、操作中のfoopeアプリへのログインを許可します。</p>
        <label htmlFor="android-confirmation">アプリに表示された確認コード</label>
        <input id="android-confirmation" className="android-auth__input" value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" autoComplete="off" maxLength={11} placeholder="8桁の数字" aria-describedby="android-code-note" disabled={busy} required />
        <p id="android-code-note" className="google-auth__note">このコードはメールには送信されません。foopeアプリのログイン画面に表示された8桁を入力してください。ご自身でアプリから開始した場合だけ入力し、5分以内に確認してください。</p>
        <a className="android-auth__link" href="foope://auth/return">アプリへ戻って確認コードを見る</a>
        <button type="submit" className="google-auth__primary" disabled={busy}>{busy ? '確認しています…' : 'このアカウントでアプリにログイン'}</button>
        <Link className="android-auth__link" to={'/login?app_request=' + id}>別のアカウントでログイン</Link>
      </form> : ready ? <>
        <p className="google-auth__note">GoogleまたはID・パスワードでfoopeにログインした後、foopeアプリに表示された8桁を入力します。確認コードはメールには送信されません。</p>
        <Link className="google-auth__primary android-auth__link" to={'/login?app_request=' + id}>ログインへ進む</Link>
      </> : !error ? <p role="status">ログインの依頼を確認しています…</p> : null}
      {error && <p className="google-auth__error" role="alert">{error}</p>}
      {sessionChanged && <button type="button" className="google-auth__secondary" onClick={() => window.location.reload()}>アカウントを再確認</button>}
    </section>
  </main>;
}
