/** What the operations console sets, each with the value that counts until then. */
export const DEFAULTS = {
  look: "chart",
  summaries: true,
  "real-requests": false,
  "alarm-emails": true,
  "digest-hour": 8,
};

export const DIGEST_HOURS: readonly number[] = [];

export type Settings = typeof DEFAULTS;
export type Setting = keyof Settings;
