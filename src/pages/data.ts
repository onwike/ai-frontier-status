import type { History, Measured } from "../domain/availability.ts";
import type { Board } from "../domain/board.ts";
import type { Catalog } from "../domain/catalog.ts";
import type { FeedReading } from "../domain/feeds/reading.ts";
import type { Probe } from "../domain/probes.ts";
import type { ReportedState, State } from "../domain/state.ts";

/** The name of the entry that holds the page data. */
export const BOARD_KEY = "board";

/** The collector polls and probes once in each slot. */
export const SLOT_MS = 5 * 60_000;

/** One letter for each state in the record of the last day. A dash stands for a slot without a poll. */
export const LETTERS = {
  Operational: "o",
  Degraded: "d",
  Down: "x",
  Unknown: "u",
  "Not listed": "n",
} as const satisfies Record<State, string>;

/**
 * Everything the pages show, as the collector writes it. It's plain JSON, so a time is UTC text and
 * the length of a stretch is in milliseconds. References are those of the catalog.
 */
export interface PageData {
  catalog: Catalog;
  /** When the last poll finished, or null before the first one. */
  polledAt: string | null;
  /** The last good reading of each feed, with the components that the catalog names. */
  readings: Record<string, Reading>;
  /** The checked summary of the board and of each provider, with the posture it was written for. */
  summaries: Record<string, { posture: string; text: string }>;
  /** The slots of the last 24 hours, from `since` on. */
  slots: {
    since: string;
    /** A letter for each slot. */
    states: Record<string, string>;
    /** The response time of each probe, or null without a response. */
    responses: Record<string, (number | null)[]>;
  };
  probes: Record<string, ProbeRecord>;
  /** All providers together: 30 days by the hour, and 12 months by the day. */
  hours: Stretch[];
  days: Stretch[];
  /** The last 30 days of each reference, and the days (UTC) among the last 31 without a reading. */
  months: Record<string, Measured & { silent: string[] }>;
  /** The incidents that are open or ended within the last 31 days, the newest first. */
  incidents: Incident[];
  /** When the last incident of each reference ended. */
  ended: Record<string, string>;
}

interface Reading {
  readAt: string;
  states: [id: string, state: ReportedState][];
  unnamed: FeedReading["unnamed"];
}

interface ProbeRecord {
  /** The last three results, oldest first, and when the newest one was due. */
  latest: { at: string; results: readonly Probe[] } | null;
  /** The probes of the last 30 days, and how many got a response. */
  asked: number;
  answered: number;
}

export interface Stretch extends Measured {
  from: string;
}

export interface Incident {
  reference: string;
  openedAt: string;
  closedAt: string | null;
  worst: "Degraded" | "Down";
}

/** The board at the given time. A reading that has gone stale by then reads as Unknown. */
export const boardAt: (data: PageData, now: Date) => Board = () => ({
  providers: new Map(),
  products: new Map(),
  platforms: new Map(),
  cascades: [],
});

/** The summaries that hold at the given time: each one was written for exactly the current states. */
export const summariesAt: (data: PageData, now: Date) => Map<string, string> = () => new Map();

/** The states of the last 24 hours. */
export const historyOf: (data: PageData, reference: string) => History = () => [];
