/** What the operations console sets, each with the value that counts until then. */
export const DEFAULTS = {
  look: "chart",
  summaries: true,
  "real-requests": false,
  "alarm-emails": true,
  /** In New York. */
  "digest-hour": 8,
  /** In dollars, or null while none is set. */
  "monthly-limit": null as number | null,
};

/** The hours that the digest can go out at. After the last one, the mail service has the next day. */
export const DIGEST_HOURS = Array.from({ length: 19 }, (_, hour) => hour);

/** The monthly limits on offer, in whole dollars. */
export const LIMIT_RANGE = { min: 1, max: 1000 };

export type Settings = typeof DEFAULTS;
export type Setting = keyof Settings;

/** Whether a switch is locked. The one for real requests is, until there's a monthly limit to keep. */
export const isLocked = (name: Setting, settings: Settings): boolean =>
  name === "real-requests" && settings["monthly-limit"] === null;
