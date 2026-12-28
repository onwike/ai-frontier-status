import type { History, Measured } from "../domain/availability.ts";
import { readBoard, type Board } from "../domain/board.ts";
import type { PastCascade } from "../domain/cascade.ts";
import type { Catalog } from "../domain/catalog.ts";
import type { Step } from "../domain/feeds/notices.ts";
import type { FeedReading } from "../domain/feeds/reading.ts";
import type { Polls } from "../domain/official.ts";
import { postures, providerPosture, type Named } from "../domain/posture.ts";
import type { Probe, ProbeClass } from "../domain/probes.ts";
import type { ReportedState, State } from "../domain/state.ts";

export type { ProbeClass };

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
  /**
   * When the board's own polls began, and the providers and platforms whose figures begin with them.
   * Null while the charts hold no figures from before that day.
   */
  began?: { at: string; first: readonly string[] } | null;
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
  /** The real requests of the last 24 hours to each provider that had one with a known outcome. */
  requests?: Record<string, RequestRecord>;
  /** The finished hours of the last 31 days in which each reference had a reading. */
  hours: Record<string, Hours[]>;
  /** The finished days of the last 12 months, all providers together. */
  days: Stretch[];
  /** The incidents that are open or ended within the last 31 days, the newest first. */
  incidents: Incident[];
  /** What the status pages wrote about these incidents. */
  notices: Record<string, { title: string; steps: readonly Step[] }>;
  /** When the last incident of each reference ended. */
  ended: Record<string, string>;
  /** When providers and products last changed by their own status pages, where these say so. */
  changed?: Record<string, string>;
  /** The last cascade on record that is over, if there is one. */
  cascade?: PastCascade;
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

interface RequestRecord {
  /** When the last request with a known outcome went out. */
  at: string;
  /** How long its answer took, or null without one. */
  ms: number | null;
  asked: number;
  answered: number;
}

export interface Stretch extends Measured {
  from: string;
}

/** Hours in a row that went alike. The figures are those of one hour. */
export interface Hours extends Stretch {
  hours: number;
}

interface Incident {
  reference: string;
  openedAt: string;
  closedAt: string | null;
  worst: "Degraded" | "Down";
  /** The status page's title for it and the keys of its notices, if the page wrote about it. */
  told?: { title: string; notices: string[] };
}

/** What the pages show before the first poll, or while the data can't be read. */
export const noData = (catalog: Catalog, now: Date): PageData => ({
  catalog,
  polledAt: null,
  readings: {},
  summaries: {},
  slots: { since: now.toISOString(), states: {}, responses: {} },
  probes: {},
  hours: {},
  days: [],
  incidents: [],
  notices: {},
  ended: {},
});

/** The board at the given time. A reading that has gone stale by then reads as Unknown. */
export function boardAt(data: PageData, now: Date): Board {
  const probes = Object.entries(data.probes).flatMap(([reference, { latest }]) =>
    latest ? [[reference, { ...latest, at: new Date(latest.at) }] as const] : [],
  );
  return readBoard(data.catalog, { polls: pollsOf(data), probes: new Map(probes) }, now);
}

/** What a provider's status pages say about each component. One that products share counts once. */
export const componentsAt = (
  data: PageData,
  provider: PageData["catalog"]["providers"][number],
  now: Date,
): readonly Named[] => providerPosture(data.catalog, provider, pollsOf(data), now).items;

/** The summaries that hold at the given time: each one was written for exactly the current states. */
export function summariesAt(data: PageData, now: Date): Map<string, string> {
  return new Map(
    [...postures(data.catalog, pollsOf(data), now)].flatMap(([subject, posture]) => {
      const summary = data.summaries[subject];
      return summary?.posture === JSON.stringify(posture) ? [[subject, summary.text] as const] : [];
    }),
  );
}

/** The states of the last 24 hours. */
export function historyOf({ slots }: PageData, reference: string): History {
  const since = new Date(slots.since).getTime();
  return Array.from(slots.states[reference] ?? "").flatMap((letter, slot) => {
    const state = STATES.get(letter);
    return state === undefined ? [] : [{ state, readAt: new Date(since + slot * SLOT_MS) }];
  });
}

const STATES: ReadonlyMap<string, State> = new Map(
  (Object.keys(LETTERS) as State[]).map((state) => [LETTERS[state], state]),
);

const pollsOf = ({ readings }: PageData): Polls =>
  new Map(
    Object.entries(readings).map(([url, { readAt, states, unnamed }]) => [
      url,
      { readAt: new Date(readAt), reading: { states: new Map(states), unnamed } },
    ]),
  );
