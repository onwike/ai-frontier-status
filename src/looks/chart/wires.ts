/** The size of the wiring between the rows of providers and the platforms, in pixels. */
export const ROW = 76;
export const WIDTH = 168;

/** A wire from a provider's row to a platform, given how far down each of them is. */
export const wirePath = (row: number, platform: number): string =>
  `M10 ${String(row)} C78 ${String(row)} 88 ${String(platform)} ${String(WIDTH - 14)} ${String(platform)}`;
