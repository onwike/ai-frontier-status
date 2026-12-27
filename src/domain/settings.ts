/** What the operations console sets, each with the value that counts until then. */
export const DEFAULTS = {
  look: "chart",
  summaries: true,
  "real-requests": false,
  "alarm-emails": true,
  /** In New York. */
  "digest-hour": 8,
};

/** The hours that the digest can go out at. After the last one, the mail service has the next day. */
export const DIGEST_HOURS = Array.from({ length: 19 }, (_, hour) => hour);

export type Settings = typeof DEFAULTS;
export type Setting = keyof Settings;
