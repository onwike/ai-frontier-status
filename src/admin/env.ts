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
  /** The database of the contact Worker, which seals each message in an envelope. */
  SUBMISSIONS: D1Database;
  /** What opens the envelopes: PKCS #8 in base64. */
  SUBMISSIONS_PRIVATE_KEY: string;
  RESEND_API_KEY: string;
  /** Who gets the email with the messages that waited. */
  CONTACT_TO: string;
}
