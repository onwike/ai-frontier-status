import type { Catalog, Component, StatusPage, Tracked } from "./catalog.ts";
import type { FeedReading } from "./feeds/reading.ts";
import { isFresh } from "./freshness.ts";
import type { State } from "./state.ts";

/** A good reading of a feed, and when it was taken. */
export interface Poll {
  readAt: Date;
  reading: FeedReading;
}

/** The last good reading of each feed, under the feed's address. */
export type Polls = ReadonlyMap<string, Poll>;

/** The official state of everything in the catalog, under its reference. */
export function officialStates(catalog: Catalog, polls: Polls, now: Date): Map<string, State> {
  const states = new Map<string, State>();
  const rate = (owner: string, item: Tracked): State => {
    const state = officialState(item, catalog.pages, polls, now);
    states.set(`${owner}/${item.id}`, state);
    return state;
  };
  for (const { id, products } of catalog.providers)
    products.forEach((product) => rate(id, product));
  for (const { id, parts, main } of catalog.platforms) {
    const rated = parts.map((part) => ({ id: part.id, state: rate(id, part) }));
    states.set(id, platformState(rated, main));
  }
  return states;
}

/**
 * A platform stands on its main part. Without one, it's down when all of its parts are, and a single
 * part degrades it at most.
 */
function platformState(parts: readonly { id: string; state: State }[], main?: string): State {
  if (main !== undefined) {
    return combinedState(
      parts.map(({ id, state }) => ({ state, carries: id === main ? "whole" : undefined })),
    );
  }
  const state = combinedState(parts.map((part) => ({ ...part, carries: "share" })));
  const listed = parts.filter((part) => part.state !== "Not listed");
  return state === "Down" && listed.length === 1 ? "Degraded" : state;
}

/** The state a status page gives a product or a part of a platform. */
function officialState(item: Tracked, pages: Catalog["pages"], polls: Polls, now: Date): State {
  if (trustedFeeds(pages[item.page]).length === 0) return "Unknown";
  return combinedState(ratedComponents(item, pages, polls, now));
}

/** The feeds that may set a state. A page that its provider doesn't name has none. */
export const trustedFeeds = (page: StatusPage | undefined): StatusPage["feeds"] =>
  page?.namedBy ? page.feeds : [];

/** The components of a product or a part, each with its state on the status page. */
export function ratedComponents(
  { page: key, components }: Tracked,
  pages: Catalog["pages"],
  polls: Polls,
  now: Date,
): (Component & { state: State })[] {
  const readingsOf = (page: string): FeedReading[] =>
    trustedFeeds(pages[page]).flatMap(({ url }) => {
      const poll = polls.get(url);
      return poll && isFresh(poll.readAt, now) ? [poll.reading] : [];
    });
  return components.map((component) => ({
    ...component,
    state: componentState(component.id, readingsOf(component.page ?? key)),
  }));
}

/** The first feed that names the component decides. If none does, the first one's `unnamed` counts. */
function componentState(id: string, readings: readonly FeedReading[]): State {
  for (const { states } of readings) {
    const state = states.get(id);
    if (state !== undefined) return state;
  }
  return readings[0]?.unnamed ?? "Unknown";
}

/**
 * The components on the page decide, and a product isn't listed while none of its components is there.
 * Trouble with one component shows even when another is unknown.
 */
function combinedState(
  components: readonly { state: State; carries?: Component["carries"] }[],
): State {
  const listed = components.filter(({ state }) => state !== "Not listed");
  if (listed.length === 0) return "Not listed";
  if (listed.some(({ state, carries }) => state === "Down" && carries === "whole")) return "Down";
  const shares = listed.filter(({ carries }) => carries === "share");
  if (shares.length > 0 && shares.every(({ state }) => state === "Down")) return "Down";
  const states = listed.map(({ state }) => state);
  if (states.includes("Down") || states.includes("Degraded")) return "Degraded";
  return states.includes("Unknown") ? "Unknown" : "Operational";
}
