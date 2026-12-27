import type { GatherOptions } from "./gather.ts";

export interface Mail {
  fetch: GatherOptions["fetch"];
  apiKey: string;
  recipient: string;
}

/** Closes the day's digest once its hour has come, and sends each closed digest that holds an alarm. */
export const sendDigests: (db: D1Database, mail: Mail, now: Date) => Promise<void> = () =>
  Promise.resolve();
