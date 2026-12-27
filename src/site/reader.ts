import type { Reader } from "../pages/time.ts";

/** Times show in the zone that the browser names, or else in the one Cloudflare has for its address. */
export function readerOf(request: Request): Reader {
  const zones = [request.headers.get("Time-Zone"), request.cf?.timezone];
  return { now: new Date(), zone: zones.find(isZone) ?? "UTC" };
}

function isZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || zone === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
