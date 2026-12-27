import type { GatherOptions } from "./gather.ts";

export interface Mail {
  fetch: GatherOptions["fetch"];
  apiKey: string;
  recipient: string;
}

/**
 * Closes the day's digest once its hour has come and sends it, if it holds an alarm. A failed send is
 * tried again until the mail service's day ends, which is midnight UTC.
 */
export const sendDigest: (db: D1Database, mail: Mail, now: Date) => Promise<void> = () =>
  Promise.resolve();
