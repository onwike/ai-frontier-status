import { isFresh } from "./freshness.ts";
import type { State } from "./state.ts";

/** What the board's own probes found. */
export type ProbeClass = "Reachability" | "Authenticated" | "Restricted" | "Down";

/** One probe's answer, or null when none came. A server error counts as a failure too. */
export type Probe = { status: number; headers: Readonly<Record<string, string>> } | null;

/** The last probes of a product, oldest first, and when the newest one was due. */
export interface LatestProbes {
  at: Date;
  results: readonly Probe[];
}

/** This many failed probes in a row mean Down. Fewer change nothing. */
export const FAILED_PROBES_FOR_DOWN = 3;

/** The class of an endpoint by its probes, oldest first, or null while they settle nothing. */
export function probeClass(probes: readonly Probe[]): ProbeClass | null {
  const latest = probes.slice(-FAILED_PROBES_FOR_DOWN);
  if (latest.length === FAILED_PROBES_FOR_DOWN && latest.every(failed)) return "Down";
  const answer = probes.findLast((probe) => !failed(probe));
  if (!answer) return null;
  if (answer.status === 403 && isProtected(answer.headers)) return "Restricted";
  return answer.status === 401 || answer.status === 403 ? "Authenticated" : "Reachability";
}

/** The class at the given time. Probes say nothing about it once the newest one is stale. */
export function currentClass(latest: LatestProbes | undefined, now: Date): ProbeClass | null {
  return latest && isFresh(latest.at, now) ? probeClass(latest.results) : null;
}

export const agreement: (state: State, found: ProbeClass | null) => boolean | null = () => null;

export const disagreement: (
  open: boolean,
  agrees: boolean | null,
) => "begins" | "ends" | null = () => null;

function failed(probe: Probe): boolean {
  return probe === null || probe.status >= 500;
}

/** A 403 is a limit on public access when Cloudflare marks it, or when it comes as a web page. */
function isProtected(headers: Readonly<Record<string, string>>): boolean {
  const { "cf-mitigated": challenge, "content-type": type = "" } = headers;
  return challenge !== undefined || type.startsWith("text/html");
}
