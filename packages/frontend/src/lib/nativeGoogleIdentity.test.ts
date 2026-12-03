import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearNativeGoogleIdentity, requestNativeGoogleIdentity, supportsNativeGoogleSignIn } from './nativeGoogleIdentity';
import { openAndroidBrowser } from './androidApp';

// Deliberately synthetic strings. No real Google client, JWT, storage or network is used.
const challenge = { client_id: '123456789012-synthetic-client.apps.googleusercontent.com', nonce: 'a'.repeat(64) };
const credential = 'syntheticHeader.syntheticPayload.syntheticSignature';
type Command = { id: string; command: string; [key: string]: unknown };
type Bridge = { onmessage: ((event: { data: string }) => void) | null; postMessage: (value: string) => void };
const forbidden = vi.fn(() => { throw new Error('Native identity must not access network or browser storage'); });
const storage = { getItem: forbidden, setItem: forbidden, removeItem: forbidden, clear: forbidden };

function installBridge(capabilities: Record<string, unknown> | null = { google_sign_in: true }) {
  const sent: Command[] = [];
  const bridge: Bridge = {
    onmessage: null,
    postMessage: vi.fn((value: string) => {
      const command = JSON.parse(value) as Command;
      sent.push(command);
      if (command.command === 'capabilities' && capabilities) reply(command.id, { data: capabilities });
      if (command.command === 'google_signout' || command.command === 'cancel_google_signin') reply(command.id, { data: {} });
      if (command.command === 'signin' || command.command === 'website') reply(command.id, { data: { opened: true } });
    }),
  };
  const reply = (id: string, payload: Record<string, unknown>) => bridge.onmessage?.({ data: JSON.stringify({ id, ...payload }) });
  vi.stubGlobal('window', { FoopeApp: bridge, localStorage: storage, sessionStorage: storage, fetch: forbidden });
  return { bridge, sent, reply };
}

beforeEach(() => {
  vi.useFakeTimers();
  forbidden.mockClear();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', storage);
  vi.stubGlobal('fetch', forbidden);
  vi.stubGlobal('window', { localStorage: storage, sessionStorage: storage, fetch: forbidden });
  for (const method of ['log', 'warn', 'error', 'debug'] as const) vi.spyOn(console, method).mockImplementation(() => {});
});

afterEach(() => {
  try {
    expect(forbidden).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    for (const method of ['log', 'warn', 'error', 'debug'] as const) expect(console[method]).not.toHaveBeenCalled();
  } finally {
    vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
  }
});

describe('native Google identity boundary', () => {
  it('detects a missing or legacy bridge without starting native sign-in', async () => {
    expect(await supportsNativeGoogleSignIn()).toBe(false);
    await expect(requestNativeGoogleIdentity(challenge)).rejects.toThrow('WebView');
    const { sent } = installBridge({ google_sign_in: false });
    expect(await supportsNativeGoogleSignIn()).toBe(false);
    await clearNativeGoogleIdentity();
    expect(sent.map(item => item.command)).toEqual(['capabilities']);
  });

  it.each([false, 'true', 1, null, undefined])('requires boolean true for capability support (%s)', async value => {
    const { sent } = installBridge({ google_sign_in: value });
    expect(await supportsNativeGoogleSignIn()).toBe(false);
    expect(sent[0]).toEqual({ id: expect.any(String), command: 'capabilities' });
  });

  it('deduplicates concurrent capability checks and caches by bridge identity', async () => {
    const first = installBridge(null);
    const one = supportsNativeGoogleSignIn(), two = supportsNativeGoogleSignIn();
    expect(first.sent).toHaveLength(1);
    first.reply(first.sent[0].id, { data: { google_sign_in: true } });
    expect(await one).toBe(true); expect(await two).toBe(true);
    expect(await supportsNativeGoogleSignIn()).toBe(true);
    expect(first.sent).toHaveLength(1);
    const second = installBridge({ google_sign_in: false });
    expect(await supportsNativeGoogleSignIn()).toBe(false);
    expect(await supportsNativeGoogleSignIn()).toBe(false);
    expect(second.sent).toHaveLength(1);
  });

  it('treats an unsupported native command or capability timeout as unsupported', async () => {
    const legacy = installBridge(null);
    const result = supportsNativeGoogleSignIn();
    legacy.reply(legacy.sent[0].id, { error: 'unsupported' });
    expect(await result).toBe(false);
    const silent = installBridge(null);
    const timeout = supportsNativeGoogleSignIn();
    await vi.advanceTimersByTimeAsync(4000);
    expect(await timeout).toBe(false);
    expect(silent.sent.map(item => item.command)).toEqual(['capabilities']);
  });

  it('sends only the explicit challenge and returns a shape-validated synthetic credential', async () => {
    const native = installBridge();
    expect(native.sent).toHaveLength(0);
    const controller = new AbortController();
    const result = requestNativeGoogleIdentity(challenge, controller.signal);
    expect(native.sent).toEqual([{ id: expect.any(String), command: 'google_signin', ...challenge }]);
    native.reply(native.sent[0].id, { data: { credential } });
    expect(await result).toBe(credential);
    controller.abort();
    expect(native.sent).toHaveLength(1); // Settled requests release their abort listener.
  });

  it('whitelists native fields when the button supplies the full server challenge', async () => {
    const native = installBridge();
    const fullChallenge = { ...challenge, challenge_id: '10000000-0000-4000-8000-000000000001' };
    const result = requestNativeGoogleIdentity(fullChallenge);
    native.reply(native.sent[0].id, { data: { credential } });
    await expect(result).resolves.toBe(credential);
    expect(native.sent[0]).toEqual({ id: expect.any(String), command: 'google_signin', ...challenge });
  });

  it.each([
    { ...challenge, client_id: 'not-a-google-client' },
    { ...challenge, nonce: 'a'.repeat(63) },
    { ...challenge, nonce: 'A'.repeat(64) },
  ])('rejects an invalid challenge before sending a native command', async invalid => {
    const { sent } = installBridge();
    await expect(requestNativeGoogleIdentity(invalid)).rejects.toThrow();
    expect(sent).toHaveLength(0);
  });

  it.each([undefined, null, 123, '', 'two.segments', 'invalid credential with spaces'])('rejects malformed credential payloads (%s)', async invalid => {
    const native = installBridge();
    const result = requestNativeGoogleIdentity(challenge);
    native.reply(native.sent[0].id, { data: { credential: invalid } });
    await expect(result).rejects.toThrow('本人確認');
  });

  it('ignores malformed, oversized, array and uncorrelated replies until a valid reply arrives', async () => {
    const native = installBridge();
    const result = requestNativeGoogleIdentity(challenge);
    const settled = vi.fn();
    void result.then(settled, settled);
    const id = native.sent[0].id;
    native.reply('unrelated-message', { data: { credential } });
    native.bridge.onmessage?.({ data: 'not json' });
    native.bridge.onmessage?.({ data: JSON.stringify({ id, data: { credential: 'x'.repeat(12001) } }) });
    native.reply(id, { data: [] });
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    native.reply(id, { data: { credential } });
    expect(await result).toBe(credential);
  });

  it('sanitizes arbitrary native error text and recognizes native cancellation', async () => {
    const native = installBridge();
    const failure = requestNativeGoogleIdentity(challenge);
    native.reply(native.sent[0].id, { error: credential });
    await expect(failure).rejects.toThrow('操作を完了できません');
    const cancelled = requestNativeGoogleIdentity(challenge);
    native.reply(native.sent[1].id, { error: 'cancelled' });
    await expect(cancelled).rejects.toThrow('キャンセル');
  });

  it('does not post a chooser or cancellation for an already-aborted signal', async () => {
    const { sent } = installBridge();
    const controller = new AbortController(); controller.abort();
    await expect(requestNativeGoogleIdentity(challenge, controller.signal)).rejects.toThrow('キャンセル');
    expect(sent).toHaveLength(0);
  });

  it.each(['google_no_credential','google_provider','google_unsupported','google_interrupted','google_configuration','google_credential','google_unknown'])('shows a fixed actionable category for %s',async code=>{
    const native=installBridge();
    const result=requestNativeGoogleIdentity(challenge);
    native.reply(native.sent[0].id,{error:code});
    await expect(result).rejects.toThrow(/（G0[1-7]）/);
  });

  it.each(['__proto__','constructor','google_unknown private account/token'])('does not expose unrecognized provider details %s',async code=>{
    const native=installBridge();
    const result=requestNativeGoogleIdentity(challenge);
    native.reply(native.sent[0].id,{error:code});
    await expect(result).rejects.toThrow('アプリで操作を完了できませんでした。');
  });

  it('cancels the original message ID and ignores its late replies during a newer request', async () => {
    const native = installBridge();
    const controller = new AbortController();
    const old = requestNativeGoogleIdentity(challenge, controller.signal);
    const original = native.sent[0];
    controller.abort();
    await expect(old).rejects.toThrow('キャンセル');
    expect(native.sent[1]).toEqual({ id: expect.any(String), command: 'cancel_google_signin', request_id: original.id });
    expect(native.sent[1].id).not.toBe(original.id);
    const latest = requestNativeGoogleIdentity({ ...challenge, nonce: 'b'.repeat(64) });
    const latestCommand = native.sent[2];
    const settled = vi.fn(); void latest.then(settled, settled);
    native.reply(original.id, { data: { credential } });
    native.reply(original.id, { error: 'cancelled' });
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    native.reply(latestCommand.id, { data: { credential } });
    expect(await latest).toBe(credential);
  });

  it('times out a silent chooser and sends cancellation for that same request', async () => {
    const native = installBridge();
    const result = requestNativeGoogleIdentity(challenge);
    const rejected = expect(result).rejects.toThrow('応答');
    await vi.advanceTimersByTimeAsync(180000);
    await rejected;
    expect(native.sent[1]).toEqual({ id: expect.any(String), command: 'cancel_google_signin', request_id: native.sent[0].id });
    native.reply(native.sent[0].id, { data: { credential } });
  });

  it('delivers once and cannot replay a completed credential into the next operation', async () => {
    const native = installBridge();
    const first = requestNativeGoogleIdentity(challenge);
    const delivered = vi.fn(); void first.then(delivered);
    const oldId = native.sent[0].id;
    native.reply(oldId, { data: { credential } });
    await first;
    const latest = requestNativeGoogleIdentity({ ...challenge, nonce: 'b'.repeat(64) });
    const nextDelivered = vi.fn(); void latest.then(nextDelivered);
    native.reply(oldId, { data: { credential } });
    native.reply(oldId, { error: 'cancelled' });
    await Promise.resolve();
    expect(delivered).toHaveBeenCalledTimes(1);
    expect(nextDelivered).not.toHaveBeenCalled();
    native.reply(native.sent[1].id, { data: { credential } });
    await latest;
    expect(nextDelivered).toHaveBeenCalledTimes(1);
  });

  it('cleans up a thrown transport failure without leaking native exception text', async () => {
    const native = installBridge();
    vi.mocked(native.bridge.postMessage).mockImplementationOnce(() => { throw new Error(credential); });
    await expect(requestNativeGoogleIdentity(challenge)).rejects.toThrow('通信できません');
  });

  it('signs out only after support detection, without passing credentials', async () => {
    const native = installBridge();
    await clearNativeGoogleIdentity();
    expect(native.sent).toEqual([
      { id: expect.any(String), command: 'capabilities' },
      { id: expect.any(String), command: 'google_signout' },
    ]);
  });

  it('routes legacy browser replies and native identity replies through the same bus', async () => {
    const native = installBridge();
    const identity = requestNativeGoogleIdentity(challenge);
    const id = native.sent[0].id;
    const handler = native.bridge.onmessage;
    await openAndroidBrowser('00000000-0000-4000-8000-000000000001');
    expect(native.bridge.onmessage).toBe(handler);
    expect(native.sent[1]).toEqual({ id: expect.any(String), command: 'signin', request_id: '00000000-0000-4000-8000-000000000001' });
    native.reply(id, { data: { credential } });
    expect(await identity).toBe(credential);
  });

  it('rejects disconnected work and prevents the old bridge from completing a new request', async () => {
    const first = installBridge();
    const old = requestNativeGoogleIdentity(challenge);
    const rejected = expect(old).rejects.toThrow('接続が変わりました');
    const second = installBridge();
    expect(await supportsNativeGoogleSignIn()).toBe(true);
    await rejected;
    const latest = requestNativeGoogleIdentity(challenge);
    const id = second.sent[1].id;
    const settled = vi.fn(); void latest.then(settled, settled);
    first.reply(id, { data: { credential } });
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    second.reply(id, { data: { credential } });
    expect(await latest).toBe(credential);
  });
});
