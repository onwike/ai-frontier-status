/** What the board's own probes found. */
export type ProbeClass = "Reachability" | "Authenticated" | "Restricted" | "Down";

/** One probe's answer, or null when none came. A server error counts as a failure too. */
export type Probe = { status: number; headers: Readonly<Record<string, string>> } | null;

/** This many failed probes in a row mean Down. Fewer change nothing. */
export const FAILED_PROBES_FOR_DOWN = 3;

export const probeClass: (probes: readonly Probe[]) => ProbeClass | null = () => null;
