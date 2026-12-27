import type { State } from "../domain/state.ts";
import type { Gather } from "./gather.ts";
import { KEEP_DAYS } from "./retention.ts";

/** Saves what every feed answered. A poll that found trouble goes under "trouble/" and stays for good. */
export async function saveSnapshot(
  bucket: R2Bucket,
  scheduledAt: Date,
  gathers: readonly Gather[],
  states: ReadonlyMap<string, State>,
): Promise<void> {
  const trouble = [...states.values()].some((state) => state === "Degraded" || state === "Down");
  const feeds = gathers.map(({ url, at, outcome, body }) => ({ url, at, outcome, body }));
  const text = JSON.stringify({ scheduledAt, states: Object.fromEntries(states), feeds });
  const packed = new Response(text).body?.pipeThrough(new CompressionStream("gzip"));
  await bucket.put(
    `${trouble ? "trouble" : "quiet"}/${scheduledAt.toISOString()}.json.gz`,
    await new Response(packed).arrayBuffer(),
    { httpMetadata: { contentType: "application/json", contentEncoding: "gzip" } },
  );
}

/** Deletes the quiet snapshots that are past their time, the oldest first. */
export async function expireSnapshots(bucket: R2Bucket, now: Date): Promise<void> {
  const oldest = `quiet/${new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString()}`;
  for (;;) {
    const { objects } = await bucket.list({ prefix: "quiet/" });
    const expired = objects.map(({ key }) => key).filter((key) => key < oldest);
    if (expired.length === 0) return;
    await bucket.delete(expired);
  }
}
