import { useEffect, useState } from 'react';
import {
  nativeNotificationStatusSchema, notificationDeviceBindingSchema, notificationDeviceRegistrationSchema,
  type NativeNotificationStatus,
} from '@my-app/shared';
import { androidAppCommand } from './androidApp';
import client from './hc';

export interface NativeNotificationsState {
  availability: 'checking' | 'available' | 'unavailable';
  permission: NativeNotificationStatus['permission'];
  registered: boolean;
  busy: boolean;
  error: string | null;
}
export interface NativeNotificationsModel extends NativeNotificationsState {
  refresh(): Promise<void>;
  requestPermission(): Promise<void>;
}
const initial = (): NativeNotificationsState => ({
  availability: 'checking', permission: 'not_requested', registered: false, busy: false, error: null,
});
const failure = '端末通知を設定できませんでした。通信と通知の許可を確認して再試行してください。';
const capabilities = new WeakMap<object, Promise<boolean>>();
async function supports(bridge: NonNullable<Window['FoopeApp']>) {
  if (window.FoopeApp !== bridge) return false;
  let result = capabilities.get(bridge);
  if (!result) {
    result = androidAppCommand('capabilities', {}, { timeoutMs: 4000 })
      .then(value => value.push_notifications === true, () => false);
    capabilities.set(bridge, result);
  }
  return result;
}

type Owner = {
  generation: number; userId: string; accessToken: string; bridge: NonNullable<Window['FoopeApp']>;
  abort: AbortController; emit: (state: NativeNotificationsState) => void; state: NativeNotificationsState;
  binding: { id: string; token: string } | null; pending: Promise<void> | null; rerun: boolean;
  ready: Promise<unknown>; removeListeners(): void;
};

/** One coordinator owns native mutations across account changes, including late HTTP replies. */
export function createNativeNotificationsController() {
  let generation = 0;
  let current: Owner | null = null;
  let blockedToken: string | null = null;
  let nativeTail: Promise<unknown> = Promise.resolve();
  let serverTail: Promise<unknown> = Promise.resolve();
  const nativeMutation = <T,>(work: () => Promise<T>) => {
    const result = nativeTail.then(work); nativeTail = result.catch(() => undefined); return result;
  };
  const serverMutation = <T,>(work: () => Promise<T>) => {
    const result = serverTail.then(work); serverTail = result.catch(() => undefined); return result;
  };
  const owns = (owner: Owner) => current === owner && owner.generation === generation
    && !owner.abort.signal.aborted && window.FoopeApp === owner.bridge
    && localStorage.getItem('physiproof_access_token') === owner.accessToken;
  const publish = (owner: Owner, changes: Partial<NativeNotificationsState>) => {
    if (owns(owner)) { owner.state = { ...owner.state, ...changes }; owner.emit(owner.state); }
  };

  // Pin Authorization to the originating owner, including compensating DELETEs.
  async function deviceRequest(owner: Owner, method: 'POST' | 'DELETE', id?: string, token?: string) {
    const init: RequestInit = {
      headers: { Authorization: `Bearer ${owner.accessToken}` },
      credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(5000),
    };
    return method === 'POST'
      ? client.api.notifications.devices.$post({}, { init: {
        ...init, body: JSON.stringify(notificationDeviceRegistrationSchema.parse({ token })),
      } })
      : client.api.notifications.devices[':id'].$delete({ param: { id: id! } }, { init });
  }
  const revoke = async (owner: Owner, id: string) => {
    try { await deviceRequest(owner, 'DELETE', id); } catch { /* Logout and stale-response cleanup are best effort. */ }
  };
  const clearBridge = (bridge: Window['FoopeApp']) => nativeMutation(async () => {
    if (bridge && window.FoopeApp === bridge && await supports(bridge) && window.FoopeApp === bridge) {
      await androidAppCommand('notifications_clear', {}, { timeoutMs: 3000 });
    }
  }).catch(() => undefined);

  function retire(owner: Owner | null, bridge = typeof window === 'undefined' ? undefined : window.FoopeApp) {
    generation++;
    current = null;
    if (owner) {
      owner.abort.abort(); owner.removeListeners();
      owner.emit({ ...initial(), availability: 'unavailable' });
    }
    // Clear immediately; never wait for permission/status or a registration response.
    const clearing = clearBridge(bridge);
    const binding = owner?.binding;
    const revoking = owner && binding ? serverMutation(() => revoke(owner, binding.id)) : Promise.resolve();
    return Promise.allSettled([clearing, revoking]).then(() => undefined);
  }

  async function register(owner: Owner, token: string) {
    await serverMutation(async () => {
      if (!owns(owner)) return;
      if (owner.binding?.token === token && owner.state.registered) return;
      const response = await deviceRequest(owner, 'POST', undefined, token);
      if (!response.ok) throw new Error(failure);
      const binding = notificationDeviceBindingSchema.parse(await response.json());
      // Compensation stays inside the queue so it cannot delete a newer
      // registration for the same account/session after a StrictMode remount.
      if (!owns(owner)) { await revoke(owner, binding.binding_id); return; }
      const previous = owner.binding;
      owner.binding = { id: binding.binding_id, token };
      try {
        await nativeMutation(async () => {
          if (!owns(owner)) return;
          const result = await androidAppCommand('notifications_bind', { binding_id: binding.binding_id }, {
            signal: owner.abort.signal, timeoutMs: 3000,
          });
          if (result.bound !== true) throw new Error(failure);
        });
        if (!owns(owner)) { await revoke(owner, binding.binding_id); return; }
        if (previous && previous.id !== binding.binding_id) await revoke(owner, previous.id);
        publish(owner, { registered: true });
      } catch {
        await revoke(owner, binding.binding_id);
        if (owns(owner)) {
          owner.binding = null;
          await clearBridge(owner.bridge);
        }
        throw new Error(failure);
      }
    });
  }

  function refresh(requestPermission = false): Promise<void> {
    const owner = current;
    if (!owner || !owns(owner)) return Promise.resolve();
    if (owner.pending) { if (!requestPermission) owner.rerun = true; return owner.pending; }
    publish(owner, { busy: true, error: null });
    owner.pending = (async () => {
      try {
        const supported = await supports(owner.bridge);
        if (!owns(owner)) return;
        if (!supported) { publish(owner, { availability: 'unavailable', registered: false }); return; }
        await owner.ready;
        if (!owns(owner)) return;
        const status = nativeNotificationStatusSchema.parse(await androidAppCommand(
          requestPermission ? 'notifications_request' : 'notifications_status', {},
          { signal: owner.abort.signal, timeoutMs: requestPermission ? 120000 : 10000 },
        ));
        if (!owns(owner)) return;
        publish(owner, { availability: status.supported ? 'available' : 'unavailable', permission: status.permission });
        if (status.supported && status.permission === 'granted' && status.token) {
          await register(owner, status.token);
        } else {
          const binding = owner.binding;
          owner.binding = null;
          publish(owner, { registered: false });
          await clearBridge(owner.bridge);
          if (binding) await serverMutation(() => revoke(owner, binding.id));
        }
      } catch { publish(owner, { error: failure }); }
      finally {
        owner.pending = null;
        publish(owner, { busy: false });
        if (owner.rerun && owns(owner)) { owner.rerun = false; void refresh(); }
      }
    })();
    return owner.pending;
  }

  function connect(userId: string | null, emit: Owner['emit']) {
    const ready = retire(current);
    const accessToken = localStorage.getItem('physiproof_access_token');
    const bridge = typeof window === 'undefined' ? undefined : window.FoopeApp;
    if (!userId || !accessToken || accessToken === blockedToken || !bridge) {
      emit({ ...initial(), availability: 'unavailable' }); return () => {};
    }
    const owner: Owner = {
      generation, userId, accessToken, bridge, abort: new AbortController(), emit, state: initial(),
      binding: null, pending: null, rerun: false, ready, removeListeners: () => {},
    };
    current = owner;
    const changed = () => { void refresh(); };
    const expired = () => { void clear(); };
    window.addEventListener('foope-notifications-changed', changed);
    window.addEventListener('focus', changed);
    window.addEventListener('physiproof-session-expired', expired);
    owner.removeListeners = () => {
      window.removeEventListener('foope-notifications-changed', changed);
      window.removeEventListener('focus', changed);
      window.removeEventListener('physiproof-session-expired', expired);
    };
    emit(owner.state); void refresh();
    return () => { if (current === owner) void retire(owner); };
  }
  function clear() {
    // Invalidate synchronously, before the caller removes credentials or awaits
    // server logout. Late registrations can only revoke their originating owner.
    blockedToken = current?.accessToken ?? localStorage.getItem('physiproof_access_token');
    return retire(current);
  }
  return { connect, refresh: () => refresh(), requestPermission: () => refresh(true), clear };
}

const controller = createNativeNotificationsController();
export const clearNativeNotifications = () => controller.clear();

/** Mount once in Dashboard; rendering the settings panel is optional. */
export function useNativeNotifications(userId: string | null): NativeNotificationsModel {
  const [state, setState] = useState<NativeNotificationsState>(initial);
  const [, sessionChanged] = useState(0);
  const accessToken = typeof localStorage === 'undefined' ? null : localStorage.getItem('physiproof_access_token');
  useEffect(() => {
    const changed = () => sessionChanged(value => value + 1);
    window.addEventListener('storage', changed);
    window.addEventListener('physiproof-session-restored', changed);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('physiproof-session-restored', changed);
    };
  }, []);
  useEffect(() => {
    let mounted = true;
    const disconnect = controller.connect(userId, value => { if (mounted) setState(value); });
    return () => { mounted = false; disconnect(); };
  }, [userId, accessToken]);
  return { ...state, refresh: controller.refresh, requestPermission: controller.requestPermission };
}
