import type { Owner, Version } from "../pages/frame.ts";

export interface Env {
  /** Holds what the collector publishes, and the setting that chooses the look. */
  PAGES: KVNamespace;
  ASSETS: Fetcher;
  VERSION?: Version;
  OWNER?: Owner;
}

type Visit = Request<unknown, IncomingRequestCfProperties>;

const fetch: (request: Visit, env: Env) => Promise<Response> = () =>
  Promise.resolve(new Response(null, { status: 501 }));

export default { fetch };
