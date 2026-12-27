import { ShapeError } from "../shape.ts";
import type { ReportedState } from "../state.ts";

/** What one status feed said at one moment. */
export interface FeedReading {
  /** The state of each component the feed names, under the feed's own id or name for it. */
  states: ReadonlyMap<string, ReportedState>;
  /** What the feed says about a component by leaving it out. */
  unnamed: "Operational" | "Not listed";
}

export type FeedReader = (body: string) => FeedReading;

export type ComponentState = readonly [id: string, state: ReportedState];

/** For a feed that lists the page's components, so one it leaves out isn't listed. */
export function fullList(components: readonly ComponentState[]): FeedReading {
  if (components.length === 0) throw new ShapeError("The feed lists no components.");
  return { states: worstStates(components), unnamed: "Not listed" };
}

/** For a feed that lists only current events, so a component it leaves out has no event posted. */
export function currentEvents(components: readonly ComponentState[]): FeedReading {
  return { states: worstStates(components), unnamed: "Operational" };
}

const SEVERITY: Readonly<Record<ReportedState, number>> = { Operational: 0, Degraded: 1, Down: 2 };

/** Several events can name the same component, and the worst state counts. */
function worstStates(components: readonly ComponentState[]): Map<string, ReportedState> {
  const states = new Map<string, ReportedState>();
  for (const [id, state] of components) {
    const known = states.get(id);
    if (known === undefined || SEVERITY[state] > SEVERITY[known]) states.set(id, state);
  }
  return states;
}
