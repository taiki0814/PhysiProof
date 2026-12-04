import app from './index';
import { purgeRunningTelemetry } from './services/runningRetention';
import {purgeExternalRunning} from './services/externalRunningRetention';
import {purgeRouteContributions} from './routes/routeContributions';
import { saveBattleEndedNotifications } from './services/battleNotifications';
import { drainPushNotifications, type PushNotificationEnv } from './services/pushNotifications';
import type { ExecutionContext, ScheduledController } from '@cloudflare/workers-types';
type Env = PushNotificationEnv;
export default {
  fetch:app.fetch,
  scheduled(_event:ScheduledController,env:Env,ctx:ExecutionContext){
    ctx.waitUntil(purgeRunningTelemetry(env.DB));
    ctx.waitUntil(purgeExternalRunning(env.DB));
    ctx.waitUntil(purgeRouteContributions(env.DB));
    ctx.waitUntil(env.DB.prepare("DELETE FROM route_proposal_limits WHERE user_id IS NOT NULL AND next_at_ms<?").bind(Date.now()-86400000).run());
    if (_event.cron === '*/5 * * * *') {
      // Save natural completions first; the drainer then recovers/enqueues saved
      // events and retries pending sends. Retention jobs remain independent.
      ctx.waitUntil(saveBattleEndedNotifications(env.DB).then(() => drainPushNotifications(env)));
    }
  },
};
