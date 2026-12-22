import { afterEach, describe, expect, it, vi } from 'vitest';
import { canRecordRunFix, getPendingRun, requireRunSave, retryRunRequest, RUN_RETRY_DELAY,
  savePendingRun, setRunConnection, splitRunRoute, summarizeRunRoute, type PendingRun, type RunPoint } from './onlineRunRecovery';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('online run recovery', () => {
  it('pauses on browser or API loss and only resumes after both recover', () => {
    const device = { onLine: true };
    vi.stubGlobal('navigator', device);
    vi.stubGlobal('window', new EventTarget());
    expect(canRecordRunFix()).toBe(true);
    device.onLine = false;
    setRunConnection(false);
    expect(canRecordRunFix()).toBe(false);
    device.onLine = true;
    expect(canRecordRunFix()).toBe(false);
    setRunConnection(true);
    expect(canRecordRunFix()).toBe(true);
  });

  it('keeps online fixes on either side of a gap without joining them', () => {
    const before: RunPoint[] = [[35, 139], [35.0001, 139]];
    const after: RunPoint[] = [[35.01, 139], [35.0101, 139]];
    expect(splitRunRoute([...before, ...after], [2])).toEqual([before, after]);
    expect(splitRunRoute(before, [2])).toEqual([before]);
    const longer: RunPoint[] = [...after, [35.0102, 139]];
    expect(summarizeRunRoute([...before, ...longer], [2], (a,b) => Math.round(Math.abs(a[0]-b[0])*100000)))
      .toEqual({distance:30,longest:longer});
  });

  it('retries a lost network response and exposes the server rejection reason', async () => {
    vi.useFakeTimers();
    const operation = vi.fn().mockRejectedValueOnce(new TypeError('network')).mockResolvedValueOnce('saved');
    const result = retryRunRequest(operation);
    await vi.advanceTimersByTimeAsync(RUN_RETRY_DELAY);
    await expect(result).resolves.toBe('saved');
    expect(operation).toHaveBeenCalledTimes(2);
    await expect(requireRunSave(Response.json({error:'対戦期間が終了しました。'},{status:409}), '保存失敗'))
      .rejects.toMatchObject({message:'対戦期間が終了しました。',retryable:false});
    await expect(requireRunSave(Response.json({already_saved:true},{status:409}), '保存失敗'))
      .resolves.toMatchObject({status:409});
  });

  it('restores only the same user and session, within the retry period', () => {
    vi.useFakeTimers();
    const store = new Map<string,string>();
    vi.stubGlobal('sessionStorage', {
      setItem: (key: string, value: string) => store.set(key, value),
      getItem: (key: string) => store.get(key),
      removeItem: (key: string) => store.delete(key),
    });
    const run: PendingRun = {sessionId:'current',stoppedAt:Date.now(),route:[],distance_m:250,duration_sec:100};
    savePendingRun('runner',run);
    expect(getPendingRun('other',run.sessionId)).toBeNull();
    expect(getPendingRun('runner',run.sessionId)).toEqual(run);
    savePendingRun('runner', {...run, distanceSaved:true});
    expect(getPendingRun('runner',run.sessionId)?.distanceSaved).toBe(true);
    vi.advanceTimersByTime(300_000);
    expect(getPendingRun('runner',run.sessionId)).toBeNull();
  });
});
