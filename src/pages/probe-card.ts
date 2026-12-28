import { inWords } from "../domain/posture.ts";
import { SLOT_MS, type PageData, type ProbeClass } from "./data.ts";
import { DAY_MS, percent, quarters, responsesOf, type Responses } from "./figures.ts";
import { COPY } from "./copy.ts";
import { sinceOf, timeOf, type Reader } from "./time.ts";

/** What the probe of one product found. A limited endpoint has its result alone. */
export interface ProbeCard {
  result: ProbeClass | null;
  figures: readonly { value: string; name: string }[];
  /** The response times of the last 24 hours, or null without any. */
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

const { probe: LINES, requests: REQUESTS } = COPY.detail;
/** The least that the chart covers, so that small differences look small. */
const LEAST_TOP = 700;

export function probeCard(
  data: PageData,
  reference: string,
  result: ProbeClass | null,
  reader: Reader,
): ProbeCard {
  if (result === "Restricted") return { result, figures: [], chart: null };
  const responses = responsesOf(data, reference, reader);
  const { asked = 0, answered = 0 } = data.probes[reference] ?? {};
  return {
    result,
    figures: [
      ...(responses
        ? [
            { value: inMs(responses.nominal), name: COPY.liveBoard.nominal },
            { value: inMs(responses.highest), name: LINES.slowest },
          ]
        : []),
      { value: String(DAY_MS / SLOT_MS), name: LINES.checks },
      { value: asked === 0 ? COPY.noData : percent(answered / asked), name: LINES.answered },
    ],
    chart: responses && chartOf(responses, reader),
  };
}

function chartOf(responses: Responses, reader: Reader): ProbeChart {
  const { nominal, highest, slowCount, slow } = responses;
  const steps = quarters(reader);
  const top = Math.max(LEAST_TOP, Math.ceil((highest * 1.1) / 100) * 100);
  const points = steps.map(({ from, to }, index) => {
    const median = responses.quarters[index] ?? null;
    const peak = slow[index] ?? null;
    return {
      time: `${timeOf(from, reader)} to ${timeOf(to, reader)}`,
      value: median === null ? COPY.noData : `${inMs(median)}${withSlow(peak)}`,
      median,
      slow: peak,
    };
  });
  return {
    points,
    top,
    axis: [top, top / 2, 0].map(inMs),
    ticks: [0, 24, 48, 72, 95].flatMap((index) => {
      const step = steps[index];
      return step ? [timeOf(step.to, reader)] : [];
    }),
    label: `Probe response time, last 24 hours: nominal ${inMs(nominal)}, ${slowText(slowCount, highest)}`,
  };
}

const inMs = (value: number): string => `${String(value)} ms`;

const withSlow = (peak: number | null): string =>
  peak === null ? "" : `, with a slow check at ${inMs(peak)}`;

function slowText(count: number, highest: number): string {
  if (count === 0) return "no slow checks";
  return count === 1
    ? `one slow check at ${inMs(highest)}`
    : `${inWords(count)} slow checks, slowest ${inMs(highest)}`;
}

/** How a provider answered the real requests of the last 24 hours, or nothing without any. */
export function requestFigures(
  { requests }: PageData,
  provider: string,
  reader: Reader,
): ProbeCard["figures"] {
  const record = requests?.[provider];
  if (record === undefined || reader.now.getTime() - Date.parse(record.at) > DAY_MS) return [];
  const { at, ms, asked, answered } = record;
  return [
    {
      value: ms === null ? REQUESTS.none : inMs(ms),
      name: REQUESTS.last(sinceOf(new Date(at), reader)),
    },
    { value: percent(answered / asked), name: REQUESTS.answered },
  ];
}

/** "Probe: reachable, 344 ms nominal" */
export function probeLine(
  data: PageData,
  reference: string,
  result: ProbeClass | null,
  reader: Reader,
): string {
  if (result === null) return "";
  const responses =
    result === "Restricted" || result === "Down" ? null : responsesOf(data, reference, reader);
  return `Probe: ${LINES.classes[result].word}${responses ? `, ${inMs(responses.nominal)} nominal` : ""}`;
}
