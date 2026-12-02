type AppBridge = { postMessage: (data: string) => void; onmessage: ((event: { data: string }) => void) | null };
declare global { interface Window { FoopeApp?: AppBridge } }

export const androidRequestId = (value: string | null) =>
  value && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value) ? value : null;

export function isAndroidApp() {
  return typeof window !== 'undefined' && (!!window.FoopeApp || !!window.PhysiProofMotion || !!window.PhysiProofHealth
    || /FoopeAndroid\//.test(navigator.userAgent));
}

export function androidLoginReturn(search: string) {
  const id = androidRequestId(new URLSearchParams(search).get('app_request'));
  return id ? '/app-login?request=' + id : null;
}

export async function createAndroidProof() {
  const proof = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof));
  const proof_hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  return { proof, proof_hash };
}

let installed: AppBridge | undefined;
const pending = new Map<string, { bridge: AppBridge; finish: (data?: Record<string, unknown>, error?: Error) => void }>();
type AppCommand = 'signin' | 'website' | 'capabilities' | 'google_signin' | 'cancel_google_signin' | 'google_signout'
  | 'notifications_status' | 'notifications_request' | 'notifications_bind' | 'notifications_clear';

// All FoopeApp consumers share one reply handler. Never overwrite it for an individual feature.
export async function androidAppCommand(command: AppCommand, data: Record<string, string> = {}, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<Record<string, unknown>> {
  const bridge = window.FoopeApp;
  if (!bridge) throw new Error('この操作には新しいfoopeアプリと最新のAndroid System WebViewが必要です。');
  const cancellationMessage = command === 'google_signin' ? 'Googleログインをキャンセルしました。' : 'アプリの操作をキャンセルしました。';
  if (options.signal?.aborted) throw new Error(cancellationMessage);
  if (installed !== bridge) {
    for (const entry of pending.values()) entry.finish(undefined, new Error('アプリとの接続が変わりました。もう一度お試しください。'));
    installed = bridge;
    bridge.onmessage = event => {
      try {
        if (typeof event.data !== 'string' || event.data.length > 12000) return;
        const reply = JSON.parse(event.data);
        const entry = pending.get(reply.id);
        if (!entry || entry.bridge !== bridge) return;
        // Native errors are not trusted to contain user-visible text (or credentials).
        if (reply.error) entry.finish(undefined, new Error(reply.error === 'cancelled' || reply.error === 'Googleログインを中止しました。' ? 'Googleログインをキャンセルしました。' : 'アプリで操作を完了できませんでした。もう一度お試しください。'));
        else if (reply.data && typeof reply.data === 'object' && !Array.isArray(reply.data)) entry.finish(reply.data);
      } catch { /* Unrecognized replies do not complete an app request. */ }
    };
  }
  const id = crypto.randomUUID();
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const finish = (result?: Record<string, unknown>, error?: Error) => {
      if (!pending.delete(id)) return;
      clearTimeout(timer); options.signal?.removeEventListener('abort', abort);
      if (error) reject(error); else resolve(result!);
    };
    const cancelNative = () => {
      if (command !== 'google_signin') return;
      try { bridge.postMessage(JSON.stringify({ id: crypto.randomUUID(), command: 'cancel_google_signin', request_id: id })); } catch { /* Already disconnected. */ }
    };
    const abort = () => { finish(undefined, new Error(cancellationMessage)); cancelNative(); };
    const timer = setTimeout(() => { finish(undefined, new Error('アプリの応答がありません。もう一度お試しください。')); cancelNative(); }, options.timeoutMs ?? 15000);
    pending.set(id, { bridge, finish });
    options.signal?.addEventListener('abort', abort, { once: true });
    try { bridge.postMessage(JSON.stringify({ ...data, id, command })); }
    catch { finish(undefined, new Error('アプリと通信できません。アプリを開き直してください。')); }
  });
}

export async function openAndroidBrowser(requestId?: string): Promise<void> {
  if (!window.FoopeApp) throw new Error('この操作には新しいfoopeアプリと最新のAndroid System WebViewが必要です。');
  if (requestId !== undefined && !androidRequestId(requestId)) throw new Error('ログインをやり直してください。');
  try {
    const result = await androidAppCommand(requestId ? 'signin' : 'website', requestId ? { request_id: requestId } : {});
    if (result.opened !== true) throw new Error('not opened');
  } catch { throw new Error('ブラウザーを開けません。端末のブラウザー設定を確認してください。'); }
}
