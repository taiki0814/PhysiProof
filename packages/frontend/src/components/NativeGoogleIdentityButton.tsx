import { useEffect, useRef, useState } from 'react';
import { googleAuthChallengeSchema, type GoogleAuthRequest } from '@my-app/shared';
import { requestNativeGoogleIdentity, supportsNativeGoogleSignIn } from '../lib/nativeGoogleIdentity';
import { openAndroidBrowser } from '../lib/androidApp';

interface Props {
  clientId: string;
  createChallenge: () => Promise<unknown>;
  onCredential: (request: GoogleAuthRequest, expiresAt: number) => void;
  disabled?: boolean;
  linking?: boolean;
  onBusyChange?: (busy: boolean) => void;
}

export default function NativeGoogleIdentityButton({ clientId, createChallenge, onCredential, disabled, linking, onBusyChange }: Props) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operation = useRef<AbortController | null>(null);
  const callbacks = useRef({ onCredential, onBusyChange });
  callbacks.current = { onCredential, onBusyChange };
  useEffect(() => {
    let active = true;
    void supportsNativeGoogleSignIn().then(value => { if (active) setSupported(value); });
    return () => {
      active = false;
      operation.current?.abort(); operation.current = null;
      callbacks.current.onBusyChange?.(false);
    };
  }, []);

  const cancel = () => {
    operation.current?.abort(); operation.current = null;
    setWorking(false); callbacks.current.onBusyChange?.(false);
    setError('Googleログインをキャンセルしました。');
  };
  const start = async () => {
    if (disabled || operation.current || supported !== true) return;
    const controller = new AbortController(); operation.current = controller;
    setWorking(true); setError(null); callbacks.current.onBusyChange?.(true);
    const started = Date.now();
    let result: GoogleAuthRequest | undefined;
    try {
      const challenge = googleAuthChallengeSchema.parse(await createChallenge());
      if (operation.current !== controller) return;
      if (challenge.client_id !== clientId) throw new Error('Googleの認証情報が変わりました。画面を開き直してください。');
      const credential = await requestNativeGoogleIdentity(challenge, controller.signal);
      if (operation.current !== controller) return;
      if (Date.now() >= started + 270000) throw new Error('認証の有効期限が切れました。もう一度お試しください。');
      result = { challenge_id: challenge.challenge_id, credential };
    } catch (cause) {
      if (operation.current === controller) setError(cause instanceof Error && cause.name !== 'ZodError' ? cause.message : 'Googleの認証を準備できませんでした。');
    } finally {
      if (operation.current === controller) {
        operation.current = null; setWorking(false); callbacks.current.onBusyChange?.(false);
        // Release the picker busy state before the parent starts server verification.
        if (result) callbacks.current.onCredential(result, started + 270000);
      }
    }
  };

  if (supported === null) return <p className="google-auth__note" role="status">Googleログインを準備しています…</p>;
  if (!supported) return <>
    <p className="google-auth__note">このバージョンではブラウザーのプロフィール設定からGoogleを連携できます。最新版のfoopeアプリでは、端末でアカウントを選んで連携できます。</p>
    <button type="button" className="google-auth__secondary" disabled={disabled} onClick={() => { void openAndroidBrowser().catch(() => setError('ブラウザーを開けませんでした。')); }}>ブラウザーでfoopeを開く</button>
    {error && <p role="alert" className="google-auth__error">{error}</p>}
  </>;
  return <div aria-busy={working}>
    <button type="button" className="google-auth__native" disabled={disabled || working} onClick={() => { void start(); }}>{working ? 'Googleアカウントを確認しています…' : linking ? 'Googleアカウントを連携' : 'Googleでログイン'}</button>
    {working && <button type="button" className="google-auth__secondary" onClick={cancel}>キャンセル</button>}
    {error && <p role="alert" className="google-auth__error">{error}</p>}
  </div>;
}
