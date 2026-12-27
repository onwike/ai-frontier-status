import type { GatherOptions } from "./gather.ts";

export interface Mail {
  fetch: GatherOptions["fetch"];
  apiKey: string;
  recipient: string;
}

export const sendTestAlarm: (db: D1Database, mail: Mail, now: Date) => Promise<void> = () =>
  Promise.resolve();
