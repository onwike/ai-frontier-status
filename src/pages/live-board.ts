import type { Rated } from "../domain/posture.ts";
import type { ReportedState, State } from "../domain/state.ts";
import type { PageData } from "./data.ts";
import type { HistoryChart, Range } from "./history-chart.ts";
import type { Headline } from "./sentences.ts";
import type { Reader } from "./time.ts";
import type { Timeline } from "./trouble.ts";

export interface LiveBoard {
  time: string;
  poll: string;
  headline: Headline & { mark: boolean };
  /** The sentences under the headline. */
  overview: readonly { text: string; mark: boolean }[];
  /** The state that colours the marked words, which are the ones that name the status. */
  tone: Rated;
  counts: readonly { state: Rated; count: number }[];
  /** What the filter for issues says once it's on. */
  issues: string;
  providers: readonly ProviderRow[];
  platforms: readonly PlatformRow[];
  timeline: Timeline | null;
  history: HistoryChart;
}

/** What a row says when a reader selects it on the map. */
interface Panel {
  /** "OpenAI, operational. Shows what it runs on." */
  hint: string;
  text: string;
}

export interface ProviderRow {
  id: string;
  code: string;
  name: string;
  state: Rated;
  change: string;
  /** The worst state in each quarter of an hour, or null without a reading. */
  quarters: readonly (ReportedState | null)[];
  quartersLabel: string;
  availability: string;
  probe: Trace | { word: "Restricted" | "Down" } | null;
  platforms: readonly {
    id: string;
    code: string;
    troubled: boolean;
    /** The provider is in trouble too, and it depends on what is wrong there. */
    reached: boolean;
  }[];
  panel: Panel;
}

/** The response times of one product, beside its provider's name. */
export interface Trace {
  quarters: readonly (number | null)[];
  /** The first quarter of an hour of the present trouble, or null while there's none. */
  troubledFrom: number | null;
  nominal: string;
  label: string;
}

export interface PlatformRow {
  id: string;
  code: string;
  name: string;
  state: State;
  /** "Degraded since 1:12 PM" */
  stateText: string;
  providers: readonly { id: string; code: string }[];
  panel: Panel;
}

export const liveBoard: (data: PageData, reader: Reader, range: Range) => LiveBoard = () => ({
  time: "",
  poll: "",
  headline: { lead: "", marked: "", mark: false },
  overview: [],
  tone: "Unknown",
  counts: [],
  issues: "",
  providers: [],
  platforms: [],
  timeline: null,
  history: { ranges: [], buckets: [], floor: 0, axis: [], ticks: [], label: "" },
});
