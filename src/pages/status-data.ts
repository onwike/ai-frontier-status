import { isFresh } from "../domain/freshness.ts";
import { boardAt, type PageData } from "./data.ts";
import { boardState } from "./live-board.ts";

/** The state of the board and the age of its last poll, as other programs read them. */
export function statusData(data: PageData, now: Date) {
  const polledAt = data.polledAt === null ? null : new Date(data.polledAt);
  return {
    state: boardState(boardAt(data, now)).toLowerCase(),
    polled_at: data.polledAt,
    age_seconds: polledAt && Math.floor((now.getTime() - polledAt.getTime()) / 1000),
    fresh: polledAt !== null && isFresh(polledAt, now),
  };
}
