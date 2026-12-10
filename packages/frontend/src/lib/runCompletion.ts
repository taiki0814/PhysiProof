import { completeRunningSessionSchema,type CompleteRunningSession,type NativeRunState } from '@my-app/shared';

/** The route is for drawing. Reconnecting its points can invent distance across
 * rejected GPS intervals; Android's final accumulated distance is authoritative. */
export function runCompletionMetrics(native:NativeRunState|null,sessionId:string|null,browser:CompleteRunningSession):CompleteRunningSession {
  if(!native)return completeRunningSessionSchema.parse(browser);
  if(native.error||native.active||!sessionId||native.session_id!==sessionId)throw new Error('Androidの走行終了を確認できませんでした。');
  return completeRunningSessionSchema.parse({distance_m:native.distance_m,duration_sec:native.elapsed_seconds??browser.duration_sec});
}
