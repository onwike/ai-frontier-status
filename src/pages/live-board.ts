import type { Board } from "../domain/board.ts";
import { isFresh } from "../domain/freshness.ts";
import type { Named, Rated } from "../domain/posture.ts";
import type { ReportedState, State } from "../domain/state.ts";
import { boardAt, summariesAt, type PageData } from "./data.ts";
import { dayShare, MINUTE_MS, percent, quartersOf, responsesOf, worstIn } from "./figures.ts";
import { historyChart, type HistoryChart, type Range } from "./history-chart.ts";
import { linksOf, type Link } from "./links.ts";
import {
  headline,
  listed,
  overview,
  plural,
  runsOn,
  type Headline,
  type Subject,
} from "./sentences.ts";
import { agoOf, momentOf, sinceOf, whenOf, type Reader } from "./time.ts";
import {
  changeOf,
  currentRun,
  isTrouble,
  issueCount,
  lastReadingOf,
  stateSince,
  reachesOf,
  timelineOf,
  type Reach,
  type Timeline,
} from "./trouble.ts";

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

export function liveBoard(data: PageData, reader: Reader, range: Range): LiveBoard {
  const { catalog } = data;
  const board = boardAt(data, reader.now);
  const subjects = catalog.providers.map((provider): Subject & { id: string } => {
    const state = board.providers.get(provider.id) ?? "Unknown";
    return {
      id: provider.id,
      name: provider.name,
      state,
      ageMinutes: ageOf(data, provider, reader),
    };
  });
  const reaches = reachesOf(data, board);
  const reach = reaches[0] ?? null;
  const others = catalog.platforms.flatMap(({ id, name }): Named[] => {
    const state = board.platforms.get(id);
    return isTrouble(state) && id !== reach?.platform.id ? [{ name, state }] : [];
  });
  const text = summariesAt(data, reader.now).get("board") ?? overview(subjects, others);
  const states = subjects.map(({ state }) => state);
  const tone = reach?.platform.state ?? worstOf(states);
  const inTone = subjects.filter(({ state }) => state === tone).map(({ name }) => name);
  const told = text === "" ? [] : text.split(/(?<=\.) /);
  const marked =
    reach !== null || tone === "Operational"
      ? null
      : told.findIndex((sentence) => inTone.some((name) => sentence.includes(name)));
  return {
    time: momentOf(reader),
    poll: pollLine(data, reader),
    headline: { ...headline(subjects, spreadOf(reach)), mark: marked === null },
    overview: told.map((sentence, index) => ({ text: sentence, mark: index === marked })),
    tone,
    counts: ORDER.map((state) => ({ state, count: states.filter((one) => one === state).length })),
    issues: issueCount(states.filter((state) => state !== "Operational").length),
    providers: catalog.providers.map((provider) =>
      providerRow(data, board, reaches, provider, reader),
    ),
    platforms: catalog.platforms.map((platform) => platformRow(data, board, platform, reader)),
    timeline: reach && timelineOf(data, reach, reader),
    history: historyChart(data, reader, range),
  };
}

/** The order in which the board counts the states. */
const ORDER: readonly Rated[] = ["Operational", "Degraded", "Down", "Unknown"];
/** From the state that colours the board last to the one that colours it first. */
const WEIGHT: readonly Rated[] = ["Operational", "Unknown", "Degraded", "Down"];

const worstOf = (states: readonly Rated[]): Rated =>
  WEIGHT[Math.max(...states.map((state) => WEIGHT.indexOf(state)))] ?? "Unknown";

const spreadOf = (reach: Reach | null) =>
  reach && {
    platform: reach.platform.name,
    state: reach.platform.state,
    reached: reach.providers.length,
  };

/** "Live · last poll 41 s ago" */
export function pollLine({ polledAt }: PageData, reader: Reader): string {
  if (polledAt === null) return "";
  const at = new Date(polledAt);
  const ago = agoOf(at, reader);
  return isFresh(at, reader.now) ? `Live · last poll ${ago}` : `Last poll ${ago}`;
}

type Provider = PageData["catalog"]["providers"][number];
type Platform = PageData["catalog"]["platforms"][number];

function ageOf(data: PageData, provider: Provider, reader: Reader): number | null {
  const at = lastReadingOf(data, provider, reader);
  return at === null ? null : Math.ceil((reader.now.getTime() - at.getTime()) / MINUTE_MS);
}

function providerRow(
  data: PageData,
  board: Board,
  reaches: readonly Reach[],
  provider: Provider,
  reader: Reader,
): ProviderRow {
  const { id, code, name, products } = provider;
  const state = board.providers.get(id) ?? "Unknown";
  const since = changeOf(data, id, state);
  const quarters = quartersOf(data, id, reader);
  const troubledFrom =
    isTrouble(state) && since !== null ? quarters.findIndex(({ to }) => to > since) : null;
  const share = dayShare(data, id, reader);
  const links = linksOf(data.catalog, products);
  const line = whereItRuns(provider, links);
  const said = `${name}, ${state.toLowerCase()}.`;
  return {
    id,
    code,
    name,
    state,
    change: changeText(data, provider, state, since, reader),
    quarters: quarters.map(worstIn),
    quartersLabel: `Last 24 hours in 15-minute steps: ${dayText(data, provider, state, since, reader)}`,
    availability: share === null ? "No data" : percent(share),
    probe: probeOf(data, board, provider, troubledFrom, reader),
    platforms: platformsOf(data, links).map((platform) => ({
      id: platform.id,
      code: platform.code,
      troubled: isTrouble(board.platforms.get(platform.id)),
      reached: reaches.some(
        (reach) =>
          reach.platform.id === platform.id && reach.providers.some((reached) => reached.id === id),
      ),
    })),
    panel: { hint: line === "" ? said : `${said} Shows what it runs on.`, text: line },
  };
}

/** "Runs on Azure and Cloudflare.", or the catalog's line for a provider that hosts itself. */
export function whereItRuns({ products }: Provider, links: readonly Link[]): string {
  const platforms = links.filter(({ kind }) => kind === "platform");
  if (platforms.length > 0) return runsOn(platforms);
  return products.find(({ hosting }) => hosting !== undefined)?.hosting?.text ?? "";
}

function platformsOf({ catalog }: PageData, links: readonly Link[]): Platform[] {
  const ids = new Set(links.map(({ reference }) => reference?.split("/")[0]));
  return catalog.platforms.filter(({ id }) => ids.has(id));
}

function changeText(
  data: PageData,
  provider: Provider,
  state: Rated,
  since: Date | null,
  reader: Reader,
): string {
  if (state === "Unknown") {
    const age = ageOf(data, provider, reader);
    return age === null ? "" : `Last reading ${String(age)} min ago`;
  }
  return since === null ? "" : `Changed ${whenOf(since, reader)}`;
}

function dayText(
  data: PageData,
  provider: Provider,
  state: Rated,
  since: Date | null,
  reader: Reader,
): string {
  if (state === "Unknown") {
    const last = lastReadingOf(data, provider, reader);
    return last === null ? "no reading." : `no reading since ${sinceOf(last, reader)}.`;
  }
  const run = currentRun(data, provider.id);
  if (state === "Operational" && run?.wholeDay === true) return "operational throughout.";
  const start = state === "Operational" ? run?.from : since;
  const word = state.toLowerCase();
  return start ? `${word} since ${sinceOf(start, reader)}.` : `${word}.`;
}

function probeOf(
  data: PageData,
  board: Board,
  { id, drawn }: Provider,
  troubledFrom: number | null,
  reader: Reader,
): ProviderRow["probe"] {
  if (drawn === undefined) return null;
  const reference = `${id}/${drawn}`;
  const word = board.products.get(reference)?.probe;
  if (word === "Restricted" || word === "Down") return { word };
  const responses = responsesOf(data, reference, reader);
  if (responses === null) return null;
  const { quarters, nominal, highest, latest } = responses;
  return {
    quarters,
    troubledFrom,
    nominal: `${String(nominal)} ms`,
    label: `Probe response time, last 24 hours: nominal ${String(nominal)} ms, highest ${String(highest)} ms, latest ${String(latest)} ms.`,
  };
}

function platformRow(
  data: PageData,
  board: Board,
  platform: Platform,
  reader: Reader,
): PlatformRow {
  const { id, code, name } = platform;
  const state = board.platforms.get(id) ?? "Unknown";
  const change = isTrouble(state) ? changeOf(data, id, state) : null;
  const since = change && sinceOf(change, reader);
  const users = data.catalog.providers.map((provider) => ({
    provider,
    links: linksOf(data.catalog, provider.products).filter(
      ({ reference }) => reference?.split("/")[0] === id,
    ),
  }));
  const using = users.filter(({ links }) => links.length > 0);
  const lines = useLines(using.map(({ provider, links }) => ({ name: provider.name, links })));
  const shows = lines.purposes.includes(null)
    ? "run on it"
    : lines.purposes.length === 1
      ? `use it for ${String(lines.purposes[0])}`
      : "use it";
  const trouble =
    since === null ? "" : ` ${TROUBLE[state as keyof typeof TROUBLE]} since ${since}.`;
  return {
    id,
    code,
    name,
    state,
    stateText: stateSince(state, since),
    providers: using.map(({ provider }) => ({ id: provider.id, code: provider.code })),
    panel: {
      hint: `${name}, ${state.toLowerCase()}. Shows which providers ${shows}.`,
      text: `${lines.text}${trouble}`,
    },
  };
}

const TROUBLE = { Degraded: "Degraded performance", Down: "Down" } as const;

/** One sentence for the providers that run on a platform, and one for each other use. */
function useLines(users: readonly { name: string; links: readonly Link[] }[]): {
  purposes: (string | null)[];
  text: string;
} {
  const purposes = [
    ...new Set(users.flatMap(({ links }) => links.map(({ purpose }) => purpose))),
  ].toSorted((a, b) => (a === null ? -1 : b === null ? 1 : 0));
  const text = purposes.map((purpose) => {
    const names = users
      .filter(({ links }) => links.some((link) => link.purpose === purpose))
      .map(({ name }) => name);
    return purpose === null
      ? `${listed(names)} ${plural(names.length, ["runs", "run"])} on it.`
      : `${listed(names)} ${plural(names.length, ["uses", "use"])} it for ${purpose}.`;
  });
  return {
    purposes,
    text: text.length === 0 ? "No provider on this board runs on it." : text.join(" "),
  };
}
