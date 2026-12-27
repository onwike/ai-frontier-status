import type { Board } from "../domain/board.ts";
import type { PageData } from "./data.ts";
import type { Reader } from "./time.ts";

type ProbeClass = NonNullable<NonNullable<ReturnType<Board["products"]["get"]>>["probe"]>;

/** What the probe of one product found. */
export interface ProbeCard {
  result: ProbeClass | null;
  figures: readonly { value: string; name: string }[];
  /** The response times of the last 24 hours. Null without any, or when the endpoint is limited. */
  chart: ProbeChart | null;
}

export interface ProbeChart {
  points: readonly {
    time: string;
    /** "243 ms, with a slow check at 610 ms" */
    value: string;
    /** The median of the quarter of an hour, and its slowest response if that was slow. */
    median: number | null;
    slow: number | null;
  }[];
  /** The number at the top of the chart. Its foot is always 0. */
  top: number;
  axis: readonly string[];
  ticks: readonly string[];
  /** What the chart shows, for a screen reader. */
  label: string;
}

export const probeCard: (
  data: PageData,
  reference: string,
  result: ProbeClass | null,
  reader: Reader,
) => ProbeCard = () => ({ result: null, figures: [], chart: null });

export const probeLine: (
  data: PageData,
  reference: string,
  result: ProbeClass | null,
  reader: Reader,
) => string = () => "none";
