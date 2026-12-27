/** What the operations console sets, each with the value that counts until then. */
export const DEFAULTS = {
  look: "chart",
  summaries: true,
  "real-requests": false,
  "alarm-emails": true,
};

export type Settings = typeof DEFAULTS;
export type Setting = keyof Settings;
