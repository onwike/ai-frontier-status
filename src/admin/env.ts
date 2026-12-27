import type { Door } from "./access.ts";

export interface Env extends Door {
  /** Holds the settings, and the audit of their changes. */
  DB: D1Database;
  /** The store that the public Worker reads. */
  PAGES: KVNamespace;
  ASSETS: Fetcher;
  /** The address of the public site. */
  SITE: string;
  /** The part of the collector that sends a test alarm. */
  COLLECTOR: { sendTestAlarm: () => Promise<void> };
}
