/** The name of the entry that holds what the board costs. */
export const SPENDING_KEY = "spending";

/** What the board costs. It's plain JSON, and every time in it is UTC text. */
export interface SpendingData extends Spent {
  computedAt: string;
  /** The month (UTC) that the figures cover, such as "2026-12". */
  month: string;
  /** Whether the month has reached its limit, so that no paid call goes out, or null while nobody can tell. */
  limitReached: boolean | null;
  /** The sources that have a bill or a cost, by name. */
  sources: Record<string, SourceSpent>;
  /** The tokens of every AI call since midnight UTC. */
  tokensToday: number;
  /** The last real request to each provider that got one. */
  realRequests: Record<string, RealRequest>;
}

/** Dollars since the month began. */
interface Spent {
  /** Null while a bill hasn't been read for a day. */
  spent: number | null;
  /** The part that isn't on a bill, from the board's own count and the published prices. */
  estimated: number;
}

interface SourceSpent extends Spent {
  /** How far the source's bill reaches, or null without one. */
  billedUntil: string | null;
}

interface RealRequest {
  at: string;
  model: string;
  /** Whether an answer with text came back, or null when nobody can tell. */
  answered: boolean | null;
  /** The time to the whole answer. */
  ms: number | null;
  tokens: number | null;
  /** In dollars. */
  cost: number;
}
