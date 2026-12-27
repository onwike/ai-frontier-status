import type { Board } from "../domain/board.ts";
import type { Tracked } from "../domain/catalog.ts";
import { isFresh, STALE_AFTER_MINUTES } from "../domain/freshness.ts";
import { trustedFeeds } from "../domain/official.ts";
import { inWords } from "../domain/posture.ts";
import type { State } from "../domain/state.ts";
import { historyOf, type PageData } from "./data.ts";
import { DAY_MS, MINUTE_MS } from "./figures.ts";
import { capitalized, listed, plural } from "./sentences.ts";
import { timeOf, whenOf, type Reader } from "./time.ts";

export type Trouble = "Degraded" | "Down";

export const isTrouble = (state: State | undefined): state is Trouble =>
  state === "Degraded" || state === "Down";

/** The stretch up to now in which the state stayed the same, or null without a history. */
export function currentRun(
  data: PageData,
  reference: string,
): { state: State; from: Date; wholeDay: boolean } | null {
  const history = historyOf(data, reference);
  const last = history.at(-1);
  if (last === undefined) return null;
  let from = last.readAt;
  for (const { state, readAt } of history.toReversed()) {
    const gap = from.getTime() - readAt.getTime();
    if (state !== last.state || gap > STALE_AFTER_MINUTES * MINUTE_MS) break;
    from = readAt;
  }
  return { state: last.state, from, wholeDay: from.getTime() === history[0]?.readAt.getTime() };
}

/** When the present trouble began, or when the last one ended. Null when nothing on record says so. */
export function changeOf(data: PageData, reference: string, state: State): Date | null {
  if (state === "Operational") return dateFrom(data.ended[reference]);
  if (!isTrouble(state)) return null;
  const run = currentRun(data, reference);
  if (run?.state === state && !run.wholeDay) return run.from;
  const open = data.incidents.find(
    (incident) => incident.reference === reference && incident.closedAt === null,
  );
  return dateFrom(open?.openedAt) ?? run?.from ?? null;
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
    return age === null ? "" : `Last reading ${String(age)} min ago`;
  }
  return since === null ? "" : `Changed ${whenOf(since, reader)}`;
}

/** A platform in trouble with the providers in trouble that depend on what is wrong there. */
export interface Reach {
  platform: { id: string; name: string; state: Trouble };
  providers: readonly { id: string; name: string; state: Trouble }[];
}

/** Every platform in trouble that reaches a provider, the one that reaches the most first. */
export function reachesOf({ catalog }: PageData, board: Board): Reach[] {
  const reaches = catalog.platforms.flatMap(({ id, name }) => {
    const state = board.platforms.get(id);
    if (!isTrouble(state)) return [];
    const dependents = board.cascades
      .filter(({ cause }) => cause.startsWith(`${id}/`))
      .flatMap((cascade) => cascade.dependents)
      .filter((product) => isTrouble(board.products.get(product)?.state));
    const providers = catalog.providers.flatMap((provider) => {
      const now = board.providers.get(provider.id);
      const reached = dependents.some((product) => product.startsWith(`${provider.id}/`));
      return reached && isTrouble(now)
        ? [{ id: provider.id, name: provider.name, state: now }]
        : [];
    });
    return providers.length === 0 ? [] : [{ platform: { id, name, state }, providers }];
  });
  return reaches.toSorted((a, b) => b.providers.length - a.providers.length);
}

/** How trouble went from a platform to the providers that depend on it. */
export interface Timeline {
  title: string;
  /** "1:10 PM to 1:20 PM" */
  range: string;
  line: string;
  minutes: number;
  /** Who changed in which minute of the range, the platform first. */
  points: readonly { names: string; time: string; minute: number }[];
}

/** The longest time after the platform's trouble in which a provider's still counts as following it. */
const FOLLOWS_WITHIN_MINUTES = 60;
/** Two changes are never known more exactly than this, because it's the time between two polls. */
const POLL_MINUTES = 5;
const STEP_MS = 10 * MINUTE_MS;

export function timelineOf(data: PageData, reach: Reach, reader: Reader): Timeline | null {
  const { platform, providers } = reach;
  const start = changeOf(data, platform.id, platform.state);
  if (start === null || reader.now.getTime() - start.getTime() > DAY_MS) return null;
  const followed = providers
    .flatMap((provider) => {
      const at = changeOf(data, provider.id, provider.state);
      return at === null ? [] : [{ ...provider, at, after: minutesBetween(start, at) }];
    })
    .filter(({ after }) => after >= 0 && after <= FOLLOWS_WITHIN_MINUTES)
    .toSorted((a, b) => a.after - b.after);
  const last = followed.at(-1);
  if (last === undefined) return null;
  const from = Math.floor(start.getTime() / STEP_MS) * STEP_MS;
  const to = (Math.floor(last.at.getTime() / STEP_MS) + 1) * STEP_MS;
  const degraded = [platform, ...followed].every(({ state }) => state === "Degraded");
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
    range: `${timeOf(new Date(from), reader)} to ${timeOf(new Date(to), reader)}`,
    line: `${who} ${degraded ? "went degraded" : "reported trouble"} ${within}.`,
    minutes: (to - from) / MINUTE_MS,
    points: points.map(({ names, at }) => ({
      names,
      time: timeOf(at, reader),
      minute: minutesBetween(new Date(from), at),
    })),
  };
}

/** "All three" stands for everyone the headline counts. */
function followedNames(followed: readonly { name: string }[], reached: number): string {
  if (followed.length === 1 || followed.length < reached) {
    return listed(followed.map(({ name }) => name));
  }
  return followed.length === 2 ? "Both" : `All ${inWords(followed.length)}`;
}

const minutesBetween = (from: Date, to: Date): number =>
  Math.round((to.getTime() - from.getTime()) / MINUTE_MS);

/** "Degraded since 1:12 PM", or the state alone */
export function stateSince(state: State, since: string | null): string {
  return isTrouble(state) && since !== null ? `${state} since ${since}` : state;
}

/** "Three providers report issues." */
export function issueCount(count: number): string {
  if (count === 0) return "No provider reports an issue.";
  const says = plural(count, ["provider reports an issue", "providers report issues"]);
  return `${capitalized(inWords(count))} ${says}.`;
}
