import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createNativeNotificationsController, type NativeNotificationsState } from './nativeNotifications';
import { androidAppCommand } from './androidApp';
import NativeNotificationSettings from '../components/NativeNotificationSettings';

type Command = { id: string; command: string; [key: string]: unknown };
type Bridge = NonNullable<Window['FoopeApp']>;
const authA = 'a'.repeat(64), authB = 'b'.repeat(64);
const bindingA = '10000000-0000-4000-8000-000000000001';
const bindingB = '10000000-0000-4000-8000-000000000002';
const tokenA = 'synthetic-fcm-token-A', tokenB = 'synthetic-fcm-token-B';
const controllers: ReturnType<typeof createNativeNotificationsController>[] = [];
const rpc = vi.hoisted(() => ({ post: vi.fn(), remove: vi.fn() }));
vi.mock('./hc', () => ({ default: { api: { notifications: { devices: {
  $post: rpc.post, ':id': { $delete: rpc.remove },
} } } } }));
let storage: Map<string, string>;
let requestMock: Mock<[string, RequestInit], Promise<Response>>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
};
async function settle() { for (let i = 0; i < 100; i++) await Promise.resolve(); }

function installBridge(capability: Record<string, unknown> | null = { push_notifications: true }) {
  const sent: Command[] = [];
  const native = {
    status: { supported: true, permission: 'granted', token: tokenA } as Record<string, unknown>,
    request: { supported: true, permission: 'granted', token: tokenA } as Record<string, unknown>,
    autoStatus: true, autoClear: true, autoBind: true,
  };
  const bridge: Bridge = {
    onmessage: null,
    postMessage(value) {
      const command = JSON.parse(value) as Command;
      sent.push(command);
      if (command.command === 'capabilities' && capability) reply(command, capability);
      if (command.command === 'notifications_status' && native.autoStatus) reply(command, native.status);
      if (command.command === 'notifications_request') reply(command, native.request);
      if (command.command === 'notifications_clear' && native.autoClear) reply(command, { cleared: true });
      if (command.command === 'notifications_bind' && native.autoBind) reply(command, { bound: true });
      if (command.command === 'website') reply(command, { opened: true });
    },
  };
  function reply(command: Command, data: unknown) { bridge.onmessage?.({ data: JSON.stringify({ id: command.id, data }) }); }
  Object.assign(window, { FoopeApp: bridge });
  return { ...native, sent, bridge, reply, native };
}
function connect(userId = 'user-A') {
  const controller = createNativeNotificationsController(); controllers.push(controller);
  const states: NativeNotificationsState[] = [];
  const stop = controller.connect(userId, value => states.push(value));
  return { controller, states, stop, state: () => states.at(-1)! };
}
const request = (index: number) => {
  const [url, init] = requestMock.mock.calls[index] as [string, RequestInit];
  return { url, init, headers: new Headers(init.headers), body: init.body ? JSON.parse(String(init.body)) : null };
};
const lastCommand = (native: ReturnType<typeof installBridge>, command: string) => native.sent.filter(c => c.command === command).at(-1)!;

beforeEach(() => {
  vi.useFakeTimers();
  storage = new Map([['physiproof_access_token', authA]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: vi.fn(() => { throw new Error('Notification integration must not persist credentials'); }),
  });
  vi.stubGlobal('window', new EventTarget());
  requestMock = vi.fn(async (_url: string, init: RequestInit) => json(init.method === 'POST'
    ? { success: true, binding_id: bindingA } : { success: true }));
  rpc.post.mockReset().mockImplementation((_args: object, options: { init: RequestInit }) =>
    requestMock('/api/notifications/devices', { ...options.init, method: 'POST' }));
  rpc.remove.mockReset().mockImplementation(({ param }: { param: { id: string } }, options: { init: RequestInit }) =>
    requestMock('/api/notifications/devices/' + param.id, { ...options.init, method: 'DELETE' }));
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Raw fetch forbidden; notification integration must use RPC'); }));
});
afterEach(async () => {
  await Promise.all(controllers.splice(0).map(controller => controller.clear()));
  expect(localStorage.setItem).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals();
});

describe('native notification account ownership and shared app bus', () => {
  it('keeps web/old motion bridges independent and does not register without a supported FoopeApp', async () => {
    Object.assign(window, { PhysiProofMotion: {} });
    const app = connect(); await settle();
    expect(app.state().availability).toBe('unavailable');
    expect(requestMock).not.toHaveBeenCalled();
    await app.controller.requestPermission(); await app.controller.clear();
    expect(requestMock).not.toHaveBeenCalled();
  });

  it.each([false, 'true', 1, undefined])('requires the explicit boolean notification capability (%s)', async capability => {
    const native = installBridge({ push_notifications: capability, google_sign_in: true });
    const app = connect(); await settle();
    expect(app.state().availability).toBe('unavailable');
    expect(native.sent.map(c => c.command)).toEqual(['capabilities']);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('awaits capability and initial native clear before status, sharing the existing reply handler', async () => {
    const native = installBridge(null); native.native.autoClear = false;
    const app = connect(); await settle();
    expect(native.sent.map(c => c.command)).toEqual(['capabilities']);
    const handler = native.bridge.onmessage;
    native.reply(native.sent[0], { push_notifications: true }); await settle();
    expect(native.sent.map(c => c.command)).toEqual(['capabilities', 'notifications_clear']);
    const website = androidAppCommand('website'); await expect(website).resolves.toEqual({ opened: true });
    expect(native.bridge.onmessage).toBe(handler);
    native.reply(lastCommand(native, 'notifications_clear'), { cleared: true }); await settle();
    native.native.autoClear = true;
    expect(lastCommand(native, 'notifications_status')).toBeDefined();
    expect(app.state().registered).toBe(true);
  });

  it('validates and posts only the device token with pinned authentication before binding the UUID', async () => {
    const native = installBridge();
    const pending = deferred<Response>(); requestMock.mockReturnValueOnce(pending.promise);
    const app = connect(); await settle();
    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(request(0).url).toBe('/api/notifications/devices');
    expect(request(0).init.method).toBe('POST');
    expect(request(0).body).toEqual({ token: tokenA });
    expect(request(0).headers.get('Authorization')).toBe(`Bearer ${authA}`);
    expect(request(0).headers.has('X-Uniform-Admin-Token')).toBe(false);
    expect(rpc.post).toHaveBeenCalledWith({}, { init: expect.objectContaining({
      body: JSON.stringify({ token: tokenA }), headers: { Authorization: `Bearer ${authA}` },
      credentials: 'omit', cache: 'no-store', signal: expect.any(AbortSignal),
    }) });
    expect(native.sent.some(c => c.command === 'notifications_bind')).toBe(false);
    pending.resolve(json({ success: true, binding_id: bindingA })); await settle();
    expect(lastCommand(native, 'notifications_bind')).toEqual({ id: expect.any(String), command: 'notifications_bind', binding_id: bindingA });
    expect(app.state()).toMatchObject({ availability: 'available', permission: 'granted', registered: true, busy: false, error: null });
    for (const command of native.sent) {
      expect(Object.keys(command).sort()).toEqual(command.command === 'notifications_bind' ? ['binding_id', 'command', 'id'] : ['command', 'id']);
      expect(JSON.stringify(command)).not.toContain(authA);
      expect(JSON.stringify(command)).not.toContain(tokenA);
    }
  });

  it('requests permission only explicitly and refreshes on the native changed event without duplicate registration', async () => {
    const native = installBridge();
    native.native.status = { supported: true, permission: 'not_requested', token: null };
    const app = connect(); await settle();
    expect(native.sent.some(c => c.command === 'notifications_request')).toBe(false);
    expect(requestMock).not.toHaveBeenCalled();
    await app.controller.requestPermission();
    expect(app.state().registered).toBe(true);
    native.native.status = native.native.request;
    window.dispatchEvent(new Event('foope-notifications-changed')); await settle();
    expect(requestMock.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1);
    expect(native.sent.filter(c => c.command === 'notifications_request')).toHaveLength(1);
  });

  it('rotates the FCM token and revokes the preceding binding with the original owner', async () => {
    const native = installBridge(); const app = connect(); await settle();
    requestMock.mockResolvedValueOnce(json({ success: true, binding_id: bindingB }));
    native.native.status = { supported: true, permission: 'granted', token: tokenB };
    await app.controller.refresh();
    expect(request(1).body).toEqual({ token: tokenB });
    expect(lastCommand(native, 'notifications_bind').binding_id).toBe(bindingB);
    expect(request(2).url).toBe('/api/notifications/devices/' + bindingA);
    expect(request(2).init.method).toBe('DELETE');
    expect(app.state().registered).toBe(true);
  });

  it.each([
    { supported: 'true', permission: 'granted', token: tokenA },
    { supported: true, permission: 'allowed', token: tokenA },
    { supported: true, permission: 'granted', token: 'invalid\nFCM' },
  ])('rejects malformed status/registration boundaries without displaying payloads', async status => {
    const native = installBridge(); native.native.status = status;
    const app = connect(); await settle();
    expect(requestMock).not.toHaveBeenCalled();
    expect(native.sent.some(c => c.command === 'notifications_bind')).toBe(false);
    expect(app.state().error).toContain('端末通知を設定できません');
    expect(app.state().error).not.toContain(tokenA);
  });

  it.each([{ success: true, binding_id: 'not-a-uuid' }, { success: false, binding_id: bindingA }])(
    'never sends an invalid server binding to native', async body => {
      const native = installBridge(); requestMock.mockResolvedValueOnce(json(body));
      const app = connect(); await settle();
      expect(app.state().registered).toBe(false);
      expect(app.state().error).toContain('端末通知を設定できません');
      expect(native.sent.some(c => c.command === 'notifications_bind')).toBe(false);
    },
  );

  it('compensates a late account-A registration before registering B and never expires B on A’s 401', async () => {
    const native = installBridge(); const pending = deferred<Response>();
    requestMock.mockReturnValueOnce(pending.promise);
    const app = connect(); await settle();
    const expired = vi.fn(); window.addEventListener('physiproof-session-expired', expired);
    storage.set('physiproof_access_token', authB);
    const next: NativeNotificationsState[] = [];
    const stopNext = app.controller.connect('user-B', state => next.push(state)); await settle();
    expect(requestMock).toHaveBeenCalledTimes(1); // B cannot overtake the old registration.
    requestMock.mockResolvedValueOnce(json({}, 401)).mockResolvedValueOnce(json({ success: true, binding_id: bindingB }));
    pending.resolve(json({ success: true, binding_id: bindingA })); await settle();
    expect(request(1).init.method).toBe('DELETE'); expect(request(1).headers.get('Authorization')).toBe(`Bearer ${authA}`);
    expect(request(2).init.method).toBe('POST'); expect(request(2).headers.get('Authorization')).toBe(`Bearer ${authB}`);
    expect(native.sent.filter(c => c.command === 'notifications_bind').map(c => c.binding_id)).toEqual([bindingB]);
    expect(expired).not.toHaveBeenCalled(); expect(next.at(-1)?.registered).toBe(true);
    const count = native.sent.length; app.stop(); await settle(); expect(native.sent).toHaveLength(count);
    stopNext(); await settle();
  });

  it('invalidates logout synchronously and compensates a registration finishing after token removal', async () => {
    const native = installBridge(); const pending = deferred<Response>(); requestMock.mockReturnValueOnce(pending.promise);
    const app = connect(); await settle();
    const clearing = app.controller.clear();
    storage.delete('physiproof_access_token');
    await clearing;
    const emissions = app.states.length;
    pending.resolve(json({ success: true, binding_id: bindingA })); await settle();
    expect(request(1).init.method).toBe('DELETE'); expect(request(1).headers.get('Authorization')).toBe(`Bearer ${authA}`);
    expect(native.sent.some(c => c.command === 'notifications_bind')).toBe(false);
    expect(app.states).toHaveLength(emissions);
    window.dispatchEvent(new Event('foope-notifications-changed')); await settle();
    expect(requestMock).toHaveBeenCalledTimes(2);
  });

  it('clears native and owner-revokes a known binding on logout, tolerating offline failures', async () => {
    const native = installBridge(); const app = connect(); await settle();
    requestMock.mockRejectedValueOnce(new Error(authA));
    const clearing = app.controller.clear(); storage.set('physiproof_access_token', authB);
    await expect(clearing).resolves.toBeUndefined();
    expect(request(1).headers.get('Authorization')).toBe(`Bearer ${authA}`);
    expect(lastCommand(native, 'notifications_clear')).toBeDefined();
    expect(app.state()).toMatchObject({ registered: false, busy: false, error: null });
  });

  it('drops an outstanding status after logout and prevents the same logged-out session from rebinding', async () => {
    const native = installBridge(); native.native.autoStatus = false;
    const app = connect(); await settle(); const oldStatus = lastCommand(native, 'notifications_status');
    await app.controller.clear();
    native.reply(oldStatus, native.native.status); await settle();
    app.controller.connect('user-A', () => {}); await settle();
    expect(requestMock).not.toHaveBeenCalled();
    storage.set('physiproof_access_token', authB); native.native.autoStatus = true;
    app.controller.connect('user-B', () => {}); await settle();
    expect(request(0).headers.get('Authorization')).toBe(`Bearer ${authB}`);
  });

  it('compensates an interrupted native bind and serializes clear before a newer account bind', async () => {
    const native = installBridge(); native.native.autoBind = false;
    const app = connect(); await settle(); const oldBind = lastCommand(native, 'notifications_bind');
    expect(oldBind.binding_id).toBe(bindingA);
    const clearing = app.controller.clear(); storage.set('physiproof_access_token', authB);
    native.native.autoBind = true;
    requestMock.mockImplementation(async (_url: string, init: RequestInit) => json(init.method === 'POST'
      ? { success: true, binding_id: bindingB } : { success: true }));
    app.controller.connect('user-B', () => {}); await clearing; await settle();
    native.reply(oldBind, { bound: true }); await settle();
    const mutations = native.sent.filter(c => c.command === 'notifications_bind' || c.command === 'notifications_clear');
    const oldIndex = mutations.indexOf(oldBind), newIndex = mutations.findIndex(c => c.binding_id === bindingB);
    expect(newIndex).toBeGreaterThan(oldIndex);
    expect(mutations.slice(oldIndex + 1, newIndex).some(c => c.command === 'notifications_clear')).toBe(true);
  });

  it('handles a silent legacy capability timeout without sending notification commands', async () => {
    const native = installBridge(null); const app = connect();
    await vi.advanceTimersByTimeAsync(4000); await settle();
    expect(app.state().availability).toBe('unavailable');
    expect(native.sent.map(c => c.command)).toEqual(['capabilities']);
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('revokes a binding when notification permission is withdrawn and preserves the separate bell', async () => {
    const native = installBridge(); const app = connect(); await settle();
    native.native.status = { supported: true, permission: 'denied', token: null };
    window.dispatchEvent(new Event('foope-notifications-changed')); await settle();
    expect(app.state()).toMatchObject({ permission: 'denied', registered: false });
    expect(request(1).init.method).toBe('DELETE');
    const html = renderToStaticMarkup(React.createElement(NativeNotificationSettings, { notifications: {
      ...app.state(), refresh: app.controller.refresh, requestPermission: app.controller.requestPermission,
    } }));
    expect(html).toContain('アプリ内のベルから'); expect(html).toContain('通知の許可を再確認');
    expect(html).not.toContain(tokenA); expect(html).not.toContain(authA);
  });

  it('renders legacy and busy settings without offering an unsupported permission prompt', () => {
    const model = { availability: 'unavailable' as const, permission: 'not_requested' as const,
      registered: false, busy: true, error: null, refresh: vi.fn(), requestPermission: vi.fn() };
    const html = renderToStaticMarkup(React.createElement(NativeNotificationSettings, { notifications: model }));
    expect(html).toContain('Android版foope'); expect(html).toContain('disabled=""');
    expect(html).not.toContain('端末通知を許可'); expect(model.requestPermission).not.toHaveBeenCalled();
  });
});
