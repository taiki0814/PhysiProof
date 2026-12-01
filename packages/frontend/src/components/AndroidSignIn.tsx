import { useEffect, useRef, useState } from 'react';
import { androidAuthStartResultSchema, androidAuthExchangeResultSchema, type AuthSessionResponse } from '@my-app/shared';
import client from '../lib/hc';
import { createAndroidProof, openAndroidBrowser } from '../lib/androidApp';
import { readGoogleResponse } from '../lib/googleIdentity';
import './GoogleAuth.css';

type Attempt = { requestId: string; proof: string; expires: number };
export default function AndroidSignIn({ onSignedIn, onBusyChange, disabled = false }: {
  onSignedIn: (session: AuthSessionResponse) => void; onBusyChange: (busy: boolean) => void; disabled?: boolean;
}) {
  const [waiting, setWaiting] = useState(false);
  const [code, setCode] = useState('');
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef<Attempt | null>(null);
  const generation = useRef(0);
  const polling = useRef<Attempt | null>(null);
  const openingAttempt = useRef<Attempt | null>(null);
  const callbacks = useRef({ onSignedIn, onBusyChange });
  callbacks.current = { onSignedIn, onBusyChange };

  const cancel = () => {
    generation.current++; attempt.current = null; openingAttempt.current = null; setOpening(false); setWaiting(false); setCode(''); callbacks.current.onBusyChange(false);
  };
  useEffect(() => () => { generation.current++; attempt.current = null; openingAttempt.current = null; }, []);

  useEffect(() => {
    if (!waiting) return;
    const poll = async () => {
      const current = attempt.current;
      if (!current || polling.current === current || document.visibilityState === 'hidden') return;
      polling.current = current;
      try {
        if (Date.now() >= current.expires) throw new Error('ログインの有効期限が切れました。もう一度お試しください。');
        const result = androidAuthExchangeResultSchema.parse(await readGoogleResponse(
          await client.api.auth.android[':request_id'].exchange.$post({ param: { request_id: current.requestId }, json: { proof: current.proof } }),
        ));
        if (attempt.current !== current) return;
        if (result.status === 'signed_in') {
          cancel(); callbacks.current.onSignedIn(result.session);
        }
      } catch (cause) {
        if (attempt.current !== current) return;
        cancel(); setError(cause instanceof Error && cause.name !== 'ZodError' ? cause.message : 'ログインを確認できませんでした。やり直してください。');
      } finally { if (polling.current === current) polling.current = null; }
    };
    const timer = window.setInterval(() => { void poll(); }, 2500);
    const resume = () => { void poll(); };
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    void poll();
    return () => { window.clearInterval(timer); window.removeEventListener('focus', resume); document.removeEventListener('visibilitychange', resume); };
  }, [waiting]);

  const start = async () => {
    if (waiting || disabled) return;
    const run = ++generation.current;
    setWaiting(true); setError(null); callbacks.current.onBusyChange(true);
    try {
      const { proof, proof_hash } = await createAndroidProof();
      if (generation.current !== run) return;
      const result = androidAuthStartResultSchema.parse(await readGoogleResponse(await client.api.auth.android.start.$post({ json: { proof_hash } })));
      if (generation.current !== run) return;
      attempt.current = { proof, requestId: result.request_id, expires: Math.min(Date.parse(result.expires_at), Date.now() + 5 * 60 * 1000) };
      setCode(result.confirmation_code);
    } catch (cause) {
      if (generation.current !== run) return;
      cancel(); setError(cause instanceof Error && cause.name !== 'ZodError' ? cause.message : 'ログインを開始できませんでした。再試行してください。');
    }
  };

  const openBrowser = async () => {
    const current = attempt.current;
    if (!current || openingAttempt.current === current) return;
    if (Date.now() >= current.expires) {
      cancel(); setError('ログインの有効期限が切れました。もう一度お試しください。'); return;
    }
    openingAttempt.current = current; setOpening(true); setError(null);
    try { await openAndroidBrowser(current.requestId); }
    catch (cause) {
      if (attempt.current === current) setError(cause instanceof Error ? cause.message : 'ブラウザーを開けません。端末の設定を確認してください。');
    } finally {
      if (openingAttempt.current === current) { openingAttempt.current = null; setOpening(false); }
    }
  };

  return <section className="google-auth" aria-label="AndroidのGoogleログイン">
    <h4>Googleでログイン</h4>
    {waiting ? <>
      <p className="google-auth__note" role="status">{code ? 'まず、この画面の8桁の確認コードを控えてください。' : 'アプリの確認コードを準備しています…'}</p>
      {code && <output className="android-auth__code" aria-label="アプリの確認コード">{code.slice(0, 4)} {code.slice(4)}</output>}
      <p className="google-auth__note">この確認コードはメールには送信されません。Googleアカウントで本人確認した後、ブラウザーの「アプリに表示された確認コード」に入力します。有効期限は5分です。</p>
      <div className="google-auth__form">
        <button type="button" className="google-auth__primary" disabled={!code || opening} onClick={() => { void openBrowser(); }}>{opening ? 'ブラウザーを開いています…' : 'Googleログインへ進む'}</button>
        <button type="button" className="google-auth__secondary" onClick={cancel}>キャンセル</button>
      </div>
      <p className="google-auth__note">コードを忘れた場合はこのアプリ画面に戻って確認できます。ブラウザーでログインを許可したら、foopeアプリへ戻ってください。</p>
    </> : <>
      <p className="google-auth__note">Googleアカウントで本人確認します。先にアプリの確認コードを表示するので、控えてからブラウザーへ進んでください。</p>
      <button type="button" className="google-auth__primary" disabled={disabled} onClick={() => { void start(); }}>Googleでログインする</button>
    </>}
    {error && <p className="google-auth__error" role="alert">{error}</p>}
  </section>;
}
