import { isFresh } from "../domain/freshness.ts";
import type { State } from "../domain/state.ts";
import { SLOT_MS } from "../pages/data.ts";
import type { Gather } from "./gather.ts";
import { KEEP_DAYS } from "./retention.ts";

type States = Record<string, State>;

/** The slot of a poll names its snapshot. */
const keyOf = (folder: "trouble" | "quiet", slot: Date): string =>
  `${folder}/${slot.toISOString()}.json.gz`;
const slotOf = (at: Date): Date => new Date(Math.floor(at.getTime() / SLOT_MS) * SLOT_MS);
/** A quiet snapshot from before this time has gone, or goes with the next clean-up. */
const expiryAt = (now: Date): Date => new Date(now.getTime() - KEEP_DAYS * 86_400_000);

/** Saves what every feed answered. A poll that found trouble goes under "trouble/" and stays for good. */
export async function saveSnapshot(
  bucket: R2Bucket,
  scheduledAt: Date,
  gathers: readonly Gather[],
  states: ReadonlyMap<string, State>,
): Promise<void> {
  const trouble = [...states.values()].some((state) => state === "Degraded" || state === "Down");
  const feeds = gathers.map(({ url, at, outcome, body }) => ({ url, at, outcome, body }));
  const byReference = Object.fromEntries(states);
  const text = JSON.stringify({ scheduledAt, states: byReference, feeds });
  const packed = new Response(text).body?.pipeThrough(new CompressionStream("gzip"));
  await bucket.put(
    keyOf(trouble ? "trouble" : "quiet", slotOf(scheduledAt)),
    await new Response(packed).arrayBuffer(),
    {
      httpMetadata: { contentType: "application/json", contentEncoding: "gzip" },
      // The site reads the states from here, without the answers of the feeds.
      customMetadata: { states: JSON.stringify(byReference) },
    },
  );
}

/** What the last poll by a time found, or null when that poll was more than 15 minutes earlier. */
export async function snapshotAt(
  bucket: Pick<R2Bucket, "head">,
  at: Date,
  now: Date,
): Promise<{ slot: Date; states: States } | null> {
  for (let slot = slotOf(at); isFresh(slot, at); slot = new Date(slot.getTime() - SLOT_MS)) {
    const object =
      (await bucket.head(keyOf("trouble", slot))) ?? (await bucket.head(keyOf("quiet", slot)));
    if (object !== null) {
      const states = object.customMetadata?.["states"];
      return states === undefined ? null : { slot, states: JSON.parse(states) as States };
    }
    // This slot's snapshot may have gone, so the one before isn't sure to be the last.
    if (slot < expiryAt(now)) return null;
  }
  return null;
}

/** Deletes the quiet snapshots that are past their time, the oldest first. */
export async function expireSnapshots(bucket: R2Bucket, now: Date): Promise<void> {
  const oldest = `quiet/${expiryAt(now).toISOString()}`;
  for (;;) {
    const { objects } = await bucket.list({ prefix: "quiet/" });
    const expired = objects.map(({ key }) => key).filter((key) => key < oldest);
    if (expired.length === 0) return;
    await bucket.delete(expired);
  }
}
