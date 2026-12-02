/// <reference types="vite/client" />
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NotificationsCenter from '../../../frontend/src/components/NotificationsCenter';

type Element = React.ReactElement<Record<string, any>>;
type Slot = { value?: any; deps?: readonly unknown[]; cleanup?: () => void };
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), current: null as Harness | null }));
vi.mock('../../../frontend/src/lib/hc', () => ({ default: { api: { notifications: {
  $get: api.get, ':id': { read: { $post: api.post } },
} } } }));
vi.mock('react-dom', () => ({ createPortal: (children: unknown, container: unknown) => (
  { type: 'portal', props: { children, container } }
) }));

// A small hook host exercises the actual component's handlers and effect cleanup
// without adding a DOM dependency outside this task's disjoint write scope.
vi.mock('react', async importOriginal => {
  const actual = await importOriginal<typeof import('react')>();
  const next = () => {
    const host = api.current!;
    const index = host.cursor++;
    return { host, slot: host.slots[index] ??= {} };
  };
  const changed = (slot: Slot, deps?: readonly unknown[]) => !deps || !slot.deps
    || deps.length !== slot.deps.length || deps.some((dep, i) => !Object.is(dep, slot.deps![i]));
  const effect = (callback: () => void | (() => void), deps?: readonly unknown[]) => {
    const { host, slot } = next();
    if (changed(slot, deps)) {
      slot.deps = deps;
      host.effects.push(() => { slot.cleanup?.(); slot.cleanup = callback() || undefined; });
    }
  };
  const hooks = {
    useState(initial: any) {
      const { host, slot } = next();
      if (!('value' in slot)) slot.value = typeof initial === 'function' ? initial() : initial;
      return [slot.value, (value: any) => {
        if (host.unmounted) host.staleWrites++;
        const result = typeof value === 'function' ? value(slot.value) : value;
        if (!Object.is(result, slot.value)) { slot.value = result; host.dirty = true; }
      }];
    },
    useRef(initial: any) {
      const { slot } = next();
      return slot.value ??= { current: initial };
    },
    useCallback(callback: unknown, deps: readonly unknown[]) {
      const { slot } = next();
      if (changed(slot, deps)) { slot.value = callback; slot.deps = deps; }
      return slot.value;
    },
    useId: () => 'fixture-notifications', useEffect: effect, useLayoutEffect: effect,
  };
  return { ...actual, ...hooks, default: { ...actual, ...hooks } };
});

class FakeNode extends EventTarget {
  children: FakeNode[] = [];
  focus = vi.fn();
  constructor(readonly rect = { top: 8, bottom: 44, left: 8, right: 44, height: 36 }) { super(); }
  contains(node: FakeNode): boolean { return node === this || this.children.some(child => child.contains(node)); }
  getBoundingClientRect() { return this.rect; }
}
function elements(node: any): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== 'object' || !node.props) return [];
  return [node, ...elements(node.props.children)];
}
function text(node: any): string {
  if (Array.isArray(node)) return node.map(text).join('');
  if (node && typeof node === 'object') return text(node.props?.children);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}
const hosts: Harness[] = [];
class Harness {
  slots: Slot[] = [];
  effects: (() => void)[] = [];
  cursor = 0;
  dirty = true;
  unmounted = false;
  staleWrites = 0;
  tree: unknown;
  anchor = { top: 8, bottom: 44, left: 8, right: 44, height: 36 };
  readonly component: Element;
  constructor(userId = 'user') {
    this.component = NotificationsCenter({ currentUser: { uid: userId } }) as Element;
    hosts.push(this);
    this.render();
  }
  render() {
    for (let i = 0; this.dirty && i < 20; i++) {
      this.dirty = false;
      this.cursor = 0;
      api.current = this;
      this.tree = (this.component.type as (props: any) => unknown)(this.component.props);
      api.current = null;
      for (const element of elements(this.tree)) {
        const ref = (element as any).ref;
        if (ref && typeof ref === 'object') ref.current = new FakeNode(element.type === 'button'
          ? this.anchor : { top: 0, bottom: 420, left: 0, right: 360, height: 420 });
      }
      for (const effect of this.effects.splice(0)) effect();
    }
    expect(this.dirty, 'component settles without a render loop').toBe(false);
  }
  nodes() { this.render(); return elements(this.tree); }
  button(label: string) { return this.nodes().find(n => n.type === 'button' && text(n) === label)!; }
  bell() { return this.nodes().find(n => n.type === 'button' && n.props['aria-controls'])!; }
  panel() { return this.nodes().find(n => n.props['aria-label'] === '通知一覧')!; }
  open() { if (!this.bell().props['aria-expanded']) this.bell().props.onClick(); this.render(); }
  unmount() { for (const slot of this.slots) slot.cleanup?.(); this.unmounted = true; }
}
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const notification = (id: string, extra: object = {}) => ({
  id, user_id: 'user', title: `招待 ${id}`, message: '「ホーム」から対戦の申し込みが届きました。',
  type: 'battle_invitation', is_read: 0, created_at: '2026-12-01T00:00:00Z', battle_id: `battle-${id}`, ...extra,
});
const response = (notifications: object[]) => ({ ok: true, json: async () => ({ notifications }) });
async function settle(host: Harness) {
  for (let i = 0; i < 8; i++) await Promise.resolve();
  host.render();
}

beforeEach(() => {
  vi.useFakeTimers();
  api.get.mockReset().mockResolvedValue(response([]));
  api.post.mockReset().mockResolvedValue({ ok: true });
  const storage = new Map([['physiproof_access_token', 'token-user']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  vi.stubGlobal('Node', FakeNode);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { body: new FakeNode() }));
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 320, innerHeight: 640, visualViewport: undefined }));
});
afterEach(() => {
  for (const host of hosts.splice(0)) if (!host.unmounted) host.unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('NotificationsCenter review and asynchronous UI contracts', () => {
  it('shows readable invitations and review actions only for linked invitation notifications', async () => {
    api.get.mockResolvedValue(response([
      notification('a'), notification('legacy', { battle_id: null }),
      notification('level', { type: 'level_up' }), notification('private', { user_id: 'another-user' }),
      notification('malformed', { battle_id: 123 }),
    ]));
    const host = new Harness(); await settle(host); host.open(); await settle(host);
    expect(text(host.tree)).toContain('「ホーム」から対戦の申し込み');
    expect(host.nodes().filter(n => n.type === 'button' && text(n) === '対戦申し込みを確認')).toHaveLength(1);
    expect(text(host.tree)).not.toContain('招待 private');
    expect(text(host.tree)).not.toContain('招待 malformed');
    expect(host.nodes().find(n => n.type === 'portal')?.props.container).toBe(document.body);
    expect(host.panel().props.style.position).toBe('fixed');
  });

  it('dispatches the exact battle review event immediately and marks read only after API success', async () => {
    api.get.mockResolvedValue(response([notification('a')]));
    const pending = deferred<{ ok: boolean }>(); api.post.mockReturnValueOnce(pending.promise);
    const received = vi.fn(); window.addEventListener('foope-open-team-battle', received);
    const host = new Harness(); await settle(host); host.open(); await settle(host);
    host.button('対戦申し込みを確認').props.onClick();
    expect(received.mock.calls[0][0].detail).toEqual({ battleId: 'battle-a' });
    expect(api.post).toHaveBeenCalledWith({ param: { id: 'a' } });
    expect(host.bell().props['aria-label']).toContain('未読1件');
    pending.resolve({ ok: false }); await settle(host);
    expect(host.bell().props['aria-label']).toContain('未読1件');
    host.open(); await settle(host);
    host.button('対戦申し込みを確認').props.onClick(); await settle(host);
    expect(host.bell().props['aria-label']).toContain('未読0件');
    host.open(); await settle(host); // A delayed/unread GET cannot undo acknowledged reads.
    expect(host.bell().props['aria-label']).toContain('未読0件');
    expect(host.button('対戦申し込みを確認')).toBeDefined();
  });

  it('handles bulk partial HTTP/network failures and leaves newly arrived notifications unread', async () => {
    const initial = ['a', 'b', 'c'].map(id => notification(id));
    api.get.mockResolvedValue(response(initial));
    const requests = ['a', 'b', 'c'].map(() => deferred<{ ok: boolean }>());
    api.post.mockImplementation(({ param }: { param: { id: string } }) => requests[['a', 'b', 'c'].indexOf(param.id)].promise);
    const host = new Harness(); await settle(host); host.open(); await settle(host);
    host.button('すべて既読にする').props.onClick(); host.render();
    expect(host.button('既読にしています…').props.disabled).toBe(true);
    api.get.mockResolvedValue(response([...initial, notification('new')]));
    await vi.advanceTimersByTimeAsync(30000); await settle(host);
    requests[0].resolve({ ok: true }); requests[1].resolve({ ok: false }); requests[2].reject(new Error('offline'));
    await settle(host);
    expect(host.bell().props['aria-label']).toContain('未読3件');
    expect(host.button('すべて既読にする').props.disabled).toBe(false);
    expect(host.nodes().find(n => n.props.role === 'status')).toBeDefined();
    expect(api.post).toHaveBeenCalledTimes(3);
    expect(api.post).not.toHaveBeenCalledWith({ param: { id: 'new' } });
  });

  it('ignores out-of-order GETs and responses belonging to a replaced access token', async () => {
    const old = deferred<ReturnType<typeof response>>(), fresh = deferred<ReturnType<typeof response>>();
    api.get.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const host = new Harness(); host.open();
    fresh.resolve(response([notification('new')])); await settle(host);
    old.resolve(response([notification('old')])); await settle(host);
    expect(text(host.tree)).toContain('招待 new'); expect(text(host.tree)).not.toContain('招待 old');
    const stale = deferred<ReturnType<typeof response>>(); api.get.mockReturnValueOnce(stale.promise);
    await vi.advanceTimersByTimeAsync(30000);
    localStorage.setItem('physiproof_access_token', 'another-token');
    stale.resolve(response([notification('stale')])); await settle(host);
    expect(text(host.tree)).not.toContain('招待 stale');
  });

  it('isolates account keys and drops pending read/fetch completions after unmount', async () => {
    expect(NotificationsCenter({ currentUser: null })).toBeNull();
    api.get.mockResolvedValue(response([notification('a')]));
    const host = new Harness(); await settle(host); host.open(); await settle(host);
    const read = deferred<{ ok: boolean }>(), fetch = deferred<ReturnType<typeof response>>();
    api.post.mockReturnValue(read.promise); api.get.mockReturnValue(fetch.promise);
    host.button('すべて既読にする').props.onClick();
    await vi.advanceTimersByTimeAsync(30000);
    host.unmount();
    api.get.mockResolvedValue(response([]));
    const next = new Harness('another-user'); await settle(next);
    expect(next.component.key).not.toBe(host.component.key);
    read.resolve({ ok: true }); fetch.resolve(response([notification('old')])); await settle(next);
    expect(host.staleWrites).toBe(0);
    expect(next.bell().props['aria-label']).toContain('未読0件');
    expect(next.bell().props['aria-expanded']).toBe(false);
  });

  it('ignores an old-token bulk read and releases its busy state on the next owned fetch', async () => {
    api.get.mockResolvedValue(response([notification('a')]));
    const read = deferred<{ ok: boolean }>(); api.post.mockReturnValueOnce(read.promise);
    const host = new Harness(); await settle(host); host.open(); await settle(host);
    host.button('すべて既読にする').props.onClick(); host.render();
    localStorage.setItem('physiproof_access_token', 'refreshed-token');
    read.resolve({ ok: true }); await settle(host);
    expect(host.bell().props['aria-label']).toContain('未読1件');
    await vi.advanceTimersByTimeAsync(30000); await settle(host);
    expect(host.button('すべて既読にする').props.disabled).toBe(false);
    host.button('すべて既読にする').props.onClick(); await settle(host);
    expect(host.bell().props['aria-label']).toContain('未読0件');
  });

  it.each([[320, 640, 8, 8], [320, 240, 292, 205], [280, 180, 250, 150]])(
    'keeps the portal within a %ix%i viewport at either edge', async (width, height, left, top) => {
      Object.assign(window, { innerWidth: width, innerHeight: height });
      const host = new Harness(); await settle(host);
      host.anchor = { top, left, bottom: top + 36, right: left + 36, height: 36 };
      host.dirty = true; host.render(); host.open();
      const style = host.panel().props.style;
      expect(style.left).toBeGreaterThanOrEqual(12);
      expect(style.left + style.width).toBeLessThanOrEqual(width - 12);
      expect(style.top).toBeGreaterThanOrEqual(12);
      expect(style.top + Math.min(420, style.maxHeight)).toBeLessThanOrEqual(height - 12);
      document.dispatchEvent(new Event('keydown')); // Unrelated keys leave it open.
      expect(host.bell().props['aria-expanded']).toBe(true);
      document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }));
      expect(host.bell().props['aria-expanded']).toBe(false);
    },
  );

  it('repositions within a resized/offset visual viewport and keeps portal presses inside', async () => {
    const viewport = Object.assign(new EventTarget(), { offsetLeft: 50, offsetTop: 100, width: 240, height: 300 });
    Object.assign(window, { visualViewport: viewport });
    const host = new Harness(); await settle(host); host.open();
    const assertBounds = () => {
      const style = host.panel().props.style;
      expect(style.left).toBeGreaterThanOrEqual(viewport.offsetLeft + 12);
      expect(style.left + style.width).toBeLessThanOrEqual(viewport.offsetLeft + viewport.width - 12);
      expect(style.top).toBeGreaterThanOrEqual(viewport.offsetTop + 12);
      expect(style.top + Math.min(420, style.maxHeight)).toBeLessThanOrEqual(viewport.offsetTop + viewport.height - 12);
    };
    assertBounds();
    Object.assign(viewport, { offsetTop: 200, width: 200, height: 220 });
    viewport.dispatchEvent(new Event('resize')); host.render(); assertBounds();
    const inside = new Event('pointerdown');
    Object.defineProperty(inside, 'target', { value: (host.panel() as any).ref.current });
    document.dispatchEvent(inside);
    expect(host.bell().props['aria-expanded']).toBe(true);
    const outside = new Event('pointerdown');
    Object.defineProperty(outside, 'target', { value: new FakeNode() });
    document.dispatchEvent(outside);
    expect(host.bell().props['aria-expanded']).toBe(false);
  });
});
