import type { CompleteRunningSession } from '@my-app/shared';

export type RunPoint = [number, number];
export const RUN_RETRY_DELAY = 2500;
let reachable = true;

export function setRunConnection(online: boolean) {
  if (reachable === online) return;
  reachable = online;
  window.dispatchEvent(new Event('foope-run-connection'));
}

export function canRecordRunFix() {
  return reachable && navigator.onLine;
}

export function splitRunRoute(route: RunPoint[], breaks: number[]): RunPoint[][] {
  const edges = [0, ...breaks.filter(index => index > 0 && index < route.length), route.length];
  return edges.slice(1).map((end, index) => route.slice(edges[index], end));
}

export function summarizeRunRoute(route: RunPoint[], breaks: number[], distanceBetween: (a: RunPoint, b: RunPoint) => number) {
  let distance = 0;
  let longest: RunPoint[] = [];
  let longestDistance = -1;
  for (const segment of splitRunRoute(route, breaks)) {
    const length = segment.slice(1).reduce((sum, point, index) => sum + distanceBetween(segment[index], point), 0);
    distance += length;
    if (length > longestDistance) {
      longest = segment;
      longestDistance = length;
    }
  }
  return { distance, longest };
}

export class RunSaveError extends Error {
  constructor(message: string, readonly retryable: boolean) { super(message); }
}

export function isTemporaryRunStatus(status: number) {
  return status === 401 || status === 429 || status >= 500;
}

export async function requireRunSave<T extends Response>(response: T, fallback: string): Promise<T> {
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  if (response.status === 409 && body?.already_saved === true) return response;
  throw new RunSaveError(
    response.status === 401 ? '再ログイン後、この走行の保存を再試行してください。'
      : typeof body?.error === 'string' ? body.error : fallback,
    isTemporaryRunStatus(response.status),
  );
}

export async function retryRunRequest<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (error instanceof RunSaveError || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, RUN_RETRY_DELAY));
    }
  }
}

export type PendingRun = CompleteRunningSession & {
  sessionId: string;
  route: RunPoint[];
  stoppedAt: number;
  distanceSaved?: boolean;
};

const pendingKey = (uid: string) => 'physiproof_run_pending_' + uid;
export function getPendingRun(uid: string, sessionId: string | null): PendingRun | null {
  try {
    const run = JSON.parse(sessionStorage.getItem(pendingKey(uid)) ?? 'null') as PendingRun | null;
    if (run?.sessionId === sessionId && Date.now() - run.stoppedAt < 300_000) return run;
    sessionStorage.removeItem(pendingKey(uid));
  } catch { /* A blocked store should not prevent an in-memory retry. */ }
  return null;
}

export function savePendingRun(uid: string, run: PendingRun | null) {
  try {
    if (run) sessionStorage.setItem(pendingKey(uid), JSON.stringify(run));
    else sessionStorage.removeItem(pendingKey(uid));
  } catch { /* The in-memory copy remains usable. */ }
}
