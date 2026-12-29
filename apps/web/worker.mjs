import web from './.open-next/worker.js';
import { cleanup } from './activity-cleanup.mjs';

export * from './.open-next/worker.js';
export default {
  fetch: web.fetch,
  async scheduled(_event, env) {
    await cleanup(env.DB);
  },
};
