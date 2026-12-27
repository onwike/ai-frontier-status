import type { Activity } from "../domain/spending.ts";

/** The money set aside for one call. */
export interface Held {
  source: string;
  day: string;
  nanos: number;
}

/** Sets the highest cost of a call aside, or returns null when the call may not go out. */
export const setAside: (
  db: D1Database,
  source: string,
  activity: Activity,
  at: Date,
) => Promise<Held | null> = () => Promise.resolve(null);

/** The statement that puts what a call cost in the place of the money set aside for it. */
export const settle: (
  db: D1Database,
  held: Held,
  cost: { nanos: number; tokens: number },
) => D1PreparedStatement = (db) => db.prepare("SELECT 1");
