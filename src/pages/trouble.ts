import { follows, type RatedIncident } from "../domain/cascade.ts";
import type { Tracked } from "../domain/catalog.ts";
import { isFresh, STALE_AFTER_MINUTES } from "../domain/freshness.ts";
import { trustedFeeds } from "../domain/official.ts";
import { inWords, type Reach } from "../domain/posture.ts";
import { isTrouble, type State, type Trouble } from "../domain/state.ts";
import { historyOf, type PageData } from "./data.ts";
import { DAY_MS, MINUTE_MS } from "./figures.ts";
import { listed } from "./sentences.ts";
import { ageText, dateAndTimeOf, timeOf, whenOf, type Reader } from "./time.ts";

/** The first of the readings up to now that all report normal operation, without a gap between them. */
export function calmSince(data: PageData, reference: string): Date | null {
  let since: Date | null = null;
  for (const { state, readAt } of historyOf(data, reference).toReversed()) {
    const gap = since === null ? 0 : since.getTime() - readAt.getTime();
    if (state !== "Operational" || gap > STALE_AFTER_MINUTES * MINUTE_MS) break;
    since = readAt;
  }
  return since;
}

/** When the open incident began, or when the last one ended. Null when nothing on record says so. */
export function changeOf(data: PageData, reference: string, state: State): Date | null {
  if (state === "Operational") return dateFrom(data.ended[reference]);
  if (!isTrouble(state)) return null;
  const open = data.incidents.find(
    (incident) => incident.reference === reference && incident.closedAt === null,
  );
  return dateFrom(open?.openedAt);
}

/** The same by the provider's own status page, where that gives a time, or else by the board. */
export function ownChangeOf(data: PageData, reference: string, state: State): Date | null {
  const noticed = changeOf(data, reference, state);
  return noticed && (dateFrom(data.changed?.[reference]) ?? noticed);
}

const dateFrom = (text: string | undefined): Date | null =>
  text === undefined ? null : new Date(text);

/** When the feeds that have gone stale were last read, the newest reading among them. */
export function lastReadingOf(
  { catalog: { pages }, readings }: PageData,
  tracked: readonly Tracked[],
  { now }: Reader,
): Date | null {
  const feeds = tracked.flatMap(({ page, components }) =>
    [page, ...components.flatMap((component) => component.page ?? [])].flatMap((key) =>
      trustedFeeds(pages[key]),
    ),
  );
  const stale = feeds
    .flatMap(({ url }) => dateFrom(readings[url]?.readAt) ?? [])
    .filter((readAt) => !isFresh(readAt, now));
  return stale.length === 0 ? null : new Date(Math.max(...stale.map((at) => at.getTime())));
}

/** How many minutes ago that was. */
export function ageOf(data: PageData, tracked: readonly Tracked[], reader: Reader): number | null {
  const at = lastReadingOf(data, tracked, reader);
  return at === null ? null : Math.ceil((reader.now.getTime() - at.getTime()) / MINUTE_MS);
}

/** "Changed 1:14 PM today", or "Last reading 22 min ago" */
export function changeText(
  data: PageData,
  tracked: readonly Tracked[],
  state: State,
  since: Date | null,
  reader: Reader,
): string {
  if (state === "Unknown") {
    const age = ageOf(data, tracked, reader);
    return age === null ? "" : `Last reading ${ageText(age)} ago`;
  }
  return since === null ? "" : `Changed ${whenOf(since, reader)}`;
}

/** How trouble went from a platform to the providers that depend on it. */
export interface Timeline {
  title: string;
  /** "1:10 PM to 1:20 PM", and "Dec 14, 1:10 PM to 1:20 PM" once it's over */
  range: string;
  line: string;
  minutes: number;
  /** Who changed in which minute of the range, the platform first. */
  points: readonly { names: string; time: string; minute: number }[];
  /** Whether it's the last cascade on record, which a reader can replay. */
  isPast: boolean;
}

/** Two changes are never known more exactly than this, because it's the time between two polls. */
const POLL_MINUTES = 5;
const STEP_MS = 10 * MINUTE_MS;

/** How the present trouble spreads. */
export function openTimeline(
  data: PageData,
  { platform, providers }: Reach,
  reader: Reader,
): Timeline | null {
  const at = changeOf(data, platform.id, platform.state);
  if (at === null || reader.now.getTime() - at.getTime() > DAY_MS) return null;
  const troubled = providers.map((provider) => {
    const since = changeOf(data, provider.id, provider.state);
    const state = since ? firstState(data, provider, since) : provider.state;
    return { name: provider.name, began: [state], at: since };
  });
  return timelineOf({ platform: { ...platform, at }, providers: troubled, isPast: false }, reader);
}

/** How the trouble of the last cascade on record spread. */
export function pastTimeline({ catalog, cascade }: PageData, reader: Reader): Timeline | null {
  if (cascade === undefined) return null;
  const names = new Map(
    [...catalog.platforms, ...catalog.providers].map(({ id, name }) => [id, name]),
  );
  // An imported time has seconds, and a timeline counts in minutes.
  const since = ({ reference, openedAt }: RatedIncident) => ({
    name: names.get(reference) ?? reference,
    at: new Date(Math.floor(Date.parse(openedAt) / MINUTE_MS) * MINUTE_MS),
  });
  const platform = { ...since(cascade.platform), state: cascade.platform.worst };
  // An incident keeps its worst state, so one that reached Down may have begun as Degraded.
  const providers = cascade.providers.map((incident) => ({
    ...since(incident),
    began: incident.worst === "Down" ? BOTH : [incident.worst],
  }));
  return timelineOf({ platform, providers, isPast: true }, reader);
}

interface Spread {
  platform: { name: string; state: Trouble; at: Date };
  /** Every provider that the platform's trouble reached, and when its own began, and in which state. */
  providers: readonly { name: string; began: readonly Trouble[]; at: Date | null }[];
  isPast: boolean;
}

/** The timeline of a cascade, open or past. */
function timelineOf({ platform, providers, isPast }: Spread, reader: Reader): Timeline | null {
  const start = platform.at;
  const followed = providers
    .flatMap(({ name, began, at }) =>
      at === null ? [] : [{ name, began, at, after: minutesBetween(start, at) }],
    )
    .filter(({ at }) => follows(start, at))
    .toSorted((a, b) => a.after - b.after);
  const last = followed.at(-1);
  if (last === undefined) return null;
  const from = Math.floor(start.getTime() / STEP_MS) * STEP_MS;
  const to = (Math.floor(last.at.getTime() / STEP_MS) + 1) * STEP_MS;
  const moments = Map.groupBy(followed, ({ at }) => at.getTime());
  const points = [
    { names: platform.name, at: start },
    ...[...moments].map(([at, those]) => ({
      names: listed(those.map(({ name }) => name)),
      at: new Date(at),
    })),
  ];
  const minutes = Math.max(POLL_MINUTES, last.after);
  const within = `within ${inWords(minutes)} minutes of ${platform.name}`;
  const who = followedNames(followed, providers.length);
  return {
    title: platform.state === "Down" ? "How the outage spread" : "How the degradation spread",
    range: `${(isPast ? dateAndTimeOf : timeOf)(new Date(from), reader)} to ${timeOf(new Date(to), reader)}`,
    line: `${who} went ${stateWords(followed)} ${within}.`,
    minutes: (to - from) / MINUTE_MS,
    points: points.map(({ names, at }) => ({
      names,
      time: timeOf(at, reader),
      minute: minutesBetween(new Date(from), at),
    })),
    isPast,
  };
}

/** "Both" and "All three" stand for everyone whom the platform's trouble reached. */
function followedNames(followed: readonly { name: string }[], reached: number): string {
  if (followed.length === 1 || followed.length < reached) {
    return listed(followed.map(({ name }) => name));
  }
  return followed.length === 2 ? "Both" : `All ${inWords(followed.length)}`;
}

/** The state in which a provider's trouble began. It may have grown worse since then. */
function firstState(data: PageData, { id, state }: Reach["providers"][number], at: Date): Trouble {
  const first = historyOf(data, id).find(({ readAt }) => readAt >= at)?.state;
  return isTrouble(first) ? first : state;
}

const BOTH: readonly Trouble[] = ["Degraded", "Down"];

/** "degraded", "down", or "degraded or down" when they differ */
const stateWords = (followed: readonly { began: readonly Trouble[] }[]): string =>
  BOTH.filter((one) => followed.some(({ began }) => began.includes(one)))
    .join(" or ")
    .toLowerCase();

const minutesBetween = (from: Date, to: Date): number =>
  Math.round((to.getTime() - from.getTime()) / MINUTE_MS);

/** "Degraded since 1:12 PM", or the state alone */
export function stateSince(state: State, since: string | null): string {
  return isTrouble(state) && since !== null ? `${state} since ${since}` : state;
}
