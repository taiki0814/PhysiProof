import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNativeRunStartup, useRunTelemetry } from './useRunTelemetry';

vi.mock('./hc', () => ({ default: {} }));
const { cleanups } = vi.hoisted(() => ({ cleanups: [] as (() => void)[] }));
// A single hook mount is enough to exercise command ordering without a DOM or permission prompt.
vi.mock('react', () => ({
  useEffect(effect: () => (() => void) | undefined) {
    const cleanup = effect();
    if (cleanup) cleanups.push(cleanup);
  },
  useRef: (value: unknown) => ({ current: value }),
  useState: (value: unknown) => [typeof value === 'function' ? value() : value, vi.fn()],
}));

const id = '00000000-0000-4000-8000-000000000001';
const state = { available: true, active: false, session_id: null, summary: null, error: null, route: [], distance_m: 0 };
type Command = { id: string; command: string; session_id?: string; high_frequency?: boolean };
type Reply = { data: unknown } | { error: string };

function fixture(responses: (command: Command) => Reply | undefined) {
  const sent: Command[] = [];
  const bridge = {
    onmessage: null as ((event: { data: string }) => void) | null,
    postMessage(message: string) {
      const command: Command = JSON.parse(message);
      sent.push(command);
      const response = responses(command);
      if (response) reply(command, response);
    },
  };
  function reply(command: Command, response: Reply) {
    bridge.onmessage?.({ data: JSON.stringify({ id: command.id, ...response }) });
  }
  vi.stubGlobal('window', { PhysiProofMotion: bridge });
  vi.stubGlobal('localStorage', { getItem: () => 'a'.repeat(64) });
  return { sent, reply };
}

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('run telemetry lifecycle', () => {
  it('does not start statistics preferences, browser uploads or polling for an ordinary Web run', async () => {
    vi.stubGlobal('window', {});
    const timer = vi.spyOn(globalThis, 'setInterval');
    try {
      // hc has no API mock here: an obsolete preferences request would fail this test.
      const motion = useRunTelemetry(id, true, vi.fn(), vi.fn());
      expect(timer).not.toHaveBeenCalled();
      expect(await motion.finish()).toBeNull();
    } finally { timer.mockRestore(); }
  });
  it('returns the complete final native distance and time, rather than only drawing points', async () => {
    const final={...state,session_id:id,route:[[35,139],[35.1,139]],distance_m:12,elapsed_seconds:120};
    fixture(command => ({data:command.command==='finish'?final:
      command.command==='snapshot'?{...final,active:true}:state}));
    const motion=useRunTelemetry(null,false,vi.fn(),vi.fn());
    await motion.start(id);
    expect(await motion.finish()).toEqual(final);
  });
  it('disarms the permission-gated attempt when the hook unmounts', async () => {
    const { sent, reply } = fixture(command => command.command === 'start' ? undefined : { data: state });
    const motion = useRunTelemetry(null, false, vi.fn(), vi.fn());
    const start = motion.start(id);
    const rejected = expect(start).rejects.toThrow('中止');
    await vi.waitFor(() => expect(sent.at(-1)?.command).toBe('start'));
    const request = sent.at(-1)!;

    cleanups.pop()?.();
    expect(sent.at(-1)).toMatchObject({ command: 'cancel', session_id: id });
    reply(request, { error: '計測の開始を中止しました。' });
    await rejected;
    expect(sent.some(message => message.command === 'snapshot')).toBe(false);
  });

  it('rejects the finish promptly when native cancel wins during upload', async () => {
    const { sent, reply } = fixture(command => {
      if (command.command === 'finish') return undefined;
      return { data: command.command === 'snapshot' ? { ...state, active: true, session_id: id } : state };
    });
    const motion = useRunTelemetry(null, false, vi.fn(), vi.fn());
    await motion.start(id);
    const finished = motion.finish();
    const rejected = expect(finished).rejects.toThrow('計測を終了しました');
    expect(sent.at(-1)?.command).toBe('finish');
    reply(sent.at(-1)!, { data: { ...state, session_id: id, error: '計測を終了しました。' } });
    await rejected;
  });
});

describe('native run startup', () => {
  it('cancels the posted start before the permission reply and ignores late success', async () => {
    const { sent, reply } = fixture(command => command.command === 'start' ? undefined : { data: state });
    const startup = createNativeRunStartup();
    const onActive = vi.fn();
    const start = startup.start(id, true, vi.fn(), onActive);
    const rejected = expect(start).rejects.toThrow('中止');
    await vi.waitFor(() => expect(sent.map(message => message.command)).toEqual(['capabilities', 'start']));
    expect(sent[1].high_frequency).toBe(true);

    startup.cancel(true);
    expect(sent[2]).toMatchObject({ command: 'cancel', session_id: id });
    reply(sent[1], { data: { ...state, active: true, session_id: id } });
    await rejected;
    expect(sent.map(message => message.command)).toEqual(['capabilities', 'start', 'cancel']);
    expect(onActive).not.toHaveBeenCalled();
  });

  it('cancels during the capability read without ever posting start', async () => {
    const { sent, reply } = fixture(() => undefined);
    const startup = createNativeRunStartup();
    const onCapability = vi.fn();
    const start = startup.start(id, false, onCapability, vi.fn());
    startup.cancel();
    reply(sent[0], { data: state });
    await expect(start).rejects.toThrow('中止');
    expect(onCapability).not.toHaveBeenCalled();
    expect(sent.map(message => message.command)).toEqual(['capabilities']);
  });

  it('disarms the native permission request when start acknowledgement times out', async () => {
    vi.useFakeTimers();
    const { sent } = fixture(command => command.command === 'start' ? undefined : { data: state });
    const startup = createNativeRunStartup();
    const start = startup.start(id, false, vi.fn(), vi.fn());
    const rejected = expect(start).rejects.toThrow('アプリの計測応答がありません');
    await vi.advanceTimersByTimeAsync(90_000);
    await rejected;
    expect(sent.map(message => message.command)).toEqual(['capabilities', 'start', 'cancel']);
    expect(sent[2].session_id).toBe(id);
  });

  it('allows GPS-only fallback when the device has no sensor', async () => {
    const { sent } = fixture(() => ({ data: { ...state, available: false } }));
    const onCapability = vi.fn(), onActive = vi.fn();
    await createNativeRunStartup().start(id, false, onCapability, onActive);
    expect(onCapability).toHaveBeenCalledWith(false);
    expect(onActive).not.toHaveBeenCalled();
    expect(sent.map(message => message.command)).toEqual(['capabilities']);
  });

  it('keeps GPS-only runs in the native background service when supported', async () => {
    const { sent } = fixture(command => ({ data: {
      ...state, available: false, background_supported: true,
      ...(command.command === 'snapshot' ? { active: true, session_id: id, started_at_ms: 1_800_000_000_000 } : {}),
    } }));
    const capability = vi.fn(), active = vi.fn();
    await createNativeRunStartup().start(id, false, capability, active);
    expect(capability).toHaveBeenCalledWith(false);
    expect(active).toHaveBeenCalledWith(expect.objectContaining({ active: true, available: false, background_supported: true, session_id: id }));
    expect(sent.map(message => message.command)).toEqual(['capabilities', 'start', 'snapshot']);
  });

  it('keeps an active run available across teardown and permits an explicit logout cancel before restore', async () => {
    const { sent } = fixture(command => ({ data: command.command === 'snapshot' ? { ...state, active: true, session_id: id } : state }));
    const startup = createNativeRunStartup();
    const onActive = vi.fn();
    await startup.start(id, false, vi.fn(), onActive);
    expect(onActive).toHaveBeenCalledWith(expect.objectContaining({ active: true, session_id: id }));
    startup.cancel();
    expect(sent.map(message => message.command)).toEqual(['capabilities', 'start', 'snapshot']);
    createNativeRunStartup().cancel(true);
    expect(sent[3]).toMatchObject({ command: 'cancel' });
    expect(sent[3]).not.toHaveProperty('session_id');
  });
});
