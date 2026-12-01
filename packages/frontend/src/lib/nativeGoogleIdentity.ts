import { googleAuthRequestSchema } from '@my-app/shared';
import { androidAppCommand } from './androidApp';

const support = new WeakMap<object, Promise<boolean>>();
export function supportsNativeGoogleSignIn(): Promise<boolean> {
  const bridge = typeof window !== 'undefined' ? window.FoopeApp : undefined;
  if (!bridge) return Promise.resolve(false);
  let result = support.get(bridge);
  if (!result) {
    result = androidAppCommand('capabilities', {}, { timeoutMs: 4000 }).then(data => data.google_sign_in === true, () => false);
    support.set(bridge, result);
  }
  return result;
}

export async function requestNativeGoogleIdentity(challenge: { client_id: string; nonce: string }, signal?: AbortSignal): Promise<string> {
  if (!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(challenge.client_id) || !/^[a-f0-9]{64}$/.test(challenge.nonce)) {
    throw new Error('Googleの認証情報が正しくありません。画面を開き直してください。');
  }
  const data = await androidAppCommand('google_signin', { client_id: challenge.client_id, nonce: challenge.nonce }, { signal, timeoutMs: 180000 });
  const credential = googleAuthRequestSchema.shape.credential.safeParse(data.credential);
  if (!credential.success) throw new Error('Googleの本人確認を取得できませんでした。再試行してください。');
  return credential.data;
}

export async function clearNativeGoogleIdentity(): Promise<void> {
  if (await supportsNativeGoogleSignIn()) await androidAppCommand('google_signout', {}, { timeoutMs: 3000 });
}
