import web from './.open-next/worker.js';
import { cleanup } from './activity-cleanup.mjs';
import { deliver } from './lib/services/digest.ts';

export * from './.open-next/worker.js';
export default {
  fetch: web.fetch,
  async scheduled(_event, env) {
    if (_event.cron === '17 2 * * *') await cleanup(env.DB);
    else await deliver(env, _event.scheduledTime);
  },
};
