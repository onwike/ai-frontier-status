import { snapshotAt } from "../collector/snapshots.ts";
import { isFresh } from "../domain/freshness.ts";
import { FILE_HEADERS, LASTING_HEADERS, MOMENT_HEADERS } from "./headers.ts";

/** Answers with what the last poll up to a time found. The address gives the time in Unix seconds. */
export async function answerSnapshot(
  bucket: Pick<R2Bucket, "head">,
  seconds: string | null,
  now: Date,
): Promise<Response> {
  const empty = (status: number) => new Response(null, { status, headers: MOMENT_HEADERS });
  // A blank text counts as no number, though Number makes a zero of it.
  const at = new Date(Number(seconds?.trim() || NaN) * 1000);
  try {
    // A text that is no number makes an invalid date, which is neither before nor after another one.
    const snapshot = at <= now ? await snapshotAt(bucket, at, now) : null;
    if (snapshot === null) return empty(404);
    const states = Object.entries(snapshot.states).map(
      ([reference, state]) => [reference, state.toLowerCase()] as const,
    );
    return Response.json(
      { scheduled_at: snapshot.slot, states: Object.fromEntries(states) },
      // The poll of a time within the last 15 minutes can still be on its way.
      { headers: isFresh(at, now) ? FILE_HEADERS : LASTING_HEADERS },
    );
  } catch (error) {
    console.error("The snapshot can't be read.", error);
    return empty(503);
  }
}
