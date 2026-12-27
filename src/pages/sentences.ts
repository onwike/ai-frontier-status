import { STALE_AFTER_MINUTES } from "../domain/freshness.ts";
import {
  inWords,
  MOST_NAMES,
  type Named,
  type Posture,
  type Rated,
  type Reach,
} from "../domain/posture.ts";
import { isTrouble, type State, type Trouble } from "../domain/state.ts";
import { ageText } from "./time.ts";

/** A provider as the sentences speak of it. */
export interface Subject extends Named {
  /** The age of its latest reading. */
  ageMinutes: number | null;
}

/** A headline in two parts. The second one names the status, and the pages mark it. */
export interface Headline {
  lead: string;
  marked: string;
}

interface Component {
  name: string;
  state: State;
}

type Forms = readonly [one: string, many: string];

const SAYS: Record<"Operational" | "Degraded" | "Down", Forms> = {
  Operational: ["reports normal operation", "report normal operation"],
  Degraded: ["reports degraded performance", "report degraded performance"],
  Down: ["reports an outage", "report outages"],
};
const IS_DOWN: Forms = ["is down", "are down"];
const PROVIDERS: Forms = ["provider", "providers"];
const NO_READING: Forms = [
  `has no reading from the last ${String(STALE_AFTER_MINUTES)} minutes`,
  `have no reading from the last ${String(STALE_AFTER_MINUTES)} minutes`,
];

export function headline(providers: readonly Subject[], spread: Reach | null): Headline {
  if (spread) {
    const { name, state } = spread.platform;
    const reached = spread.providers.length;
    const many = `${inWords(reached)} ${plural(reached, PROVIDERS)}`;
    const depend = plural(reached, ["that depends on it", "that depend on it"]);
    return state === "Degraded"
      ? { lead: `${name} and ${many}`, marked: `${depend} ${SAYS.Degraded[1]}.` }
      : {
          lead: `${name} ${SAYS.Down[0]}, and ${many}`,
          marked: `${depend} ${plural(reached, SAYS.Degraded)}.`,
        };
  }
  const total = providers.length;
  const normal = providers.filter(({ state }) => state === "Operational").length;
  const says = plural(normal, SAYS.Operational);
  if (normal === 0) return { lead: "No provider", marked: `${SAYS.Operational[0]}.` };
  if (total === 1) return { lead: "One provider", marked: `${says}.` };
  return { lead: shareOf(normal, total), marked: `providers ${says}.` };
}

/**
 * What the headline leaves open: which providers it means, and the platforms in trouble that it doesn't
 * name. Nothing while everything is fine.
 */
export function overview(providers: readonly Subject[], platforms: readonly Named[]): string {
  const normal = providers.filter(({ state }) => state === "Operational");
  if (normal.length === providers.length) return sentences(troubleOf(platforms)).join(" ");
  const unknown = providers.filter(({ state }) => state === "Unknown");
  const [first] = unknown;
  const age = unknown.length === 1 ? (first?.ageMinutes ?? null) : null;
  return sentences([
    ...troubleOf(providers),
    ...troubleOf(platforms),
    first && age !== null
      ? `${first.name}’s latest reading is ${minutes(age)} old`
      : clause(namesOf(unknown), NO_READING),
    clause(namesOf(normal), SAYS.Operational),
  ]).join(" ");
}

/** "Three providers report issues." A provider without a reading comes in a sentence of its own. */
export function issueCount(states: readonly Rated[]): string {
  const unread = states.filter((state) => state === "Unknown").length;
  const issues = states.filter(isTrouble).length;
  return sentences([
    issues === 0
      ? "No provider reports an issue"
      : `${capitalized(inWords(issues))} ${plural(issues, ["provider reports an issue", "providers report issues"])}`,
    unread === 0
      ? ""
      : `${capitalized(inWords(unread))} ${plural(unread, PROVIDERS)} ${plural(unread, NO_READING)}`,
  ]).join(" ");
}

/** The state of a provider, a product or a platform, by the components that its status page lists. */
export function providerStatus(
  { state, ageMinutes }: { state: State; ageMinutes: number | null },
  components: readonly Component[],
): string {
  if (state === "Not listed") return state;
  const shown = components.filter((item) => item.state !== "Not listed");
  if (shown.every((item) => item.state === "Unknown")) {
    return ageMinutes === null
      ? `No reading from the last ${String(STALE_AFTER_MINUTES)} minutes.`
      : `The latest reading is ${minutes(ageMinutes)} old.`;
  }
  const normal = shown.filter((item) => item.state === "Operational").length;
  return sentences([
    componentsIn("Down", shown, IS_DOWN),
    componentsIn("Degraded", shown, SAYS.Degraded),
    componentsIn("Unknown", shown, NO_READING),
    shown.length === 1
      ? componentsIn("Operational", shown, SAYS.Operational)
      : counted(normal, shown.length, SAYS.Operational),
  ]).join(" ");
}

/** What a summary has to say: a sentence for each state in trouble, and one for all the others. */
export function factsOf({ kind, items, platforms }: Posture): string[] {
  const normal = items.filter((item) => item.state === "Operational").length;
  const others = normal === 1 ? `The other ${kind}` : `All other ${kind}s`;
  return sentences([
    ...(kind === "provider"
      ? troubleOf(items)
      : [componentsIn("Down", items, IS_DOWN), componentsIn("Degraded", items, SAYS.Degraded)]),
    ...troubleOf(platforms),
    normal === 0 || normal === items.length ? "" : `${others} ${plural(normal, SAYS.Operational)}`,
  ]);
}

/** Which products are at risk, and from what. */
export function riskLine(
  products: readonly string[],
  causes: readonly { name: string; state: State }[],
): string {
  if (products.length === 0) return "";
  const troubled = (state: Trouble) =>
    clause(namesOf(causes.filter((cause) => cause.state === state)), SAYS[state]);
  const trouble = listed([troubled("Degraded"), troubled("Down")].filter((text) => text !== ""));
  return `${listed(products)} ${plural(products.length, ["is", "are"])} at risk while ${trouble}.`;
}

/** The platforms something runs on, and what it uses the others for. */
export function runsOn(platforms: readonly { name: string; purpose: string | null }[]): string {
  const hosts = platforms.filter(({ purpose }) => purpose === null).map(({ name }) => name);
  const services = platforms.flatMap(({ name, purpose }) =>
    purpose === null ? [] : [`${name} for ${purpose}`],
  );
  const parts = [
    hosts.length === 0 ? "" : `runs on ${listed(hosts)}`,
    services.length === 0 ? "" : `uses ${listed(services)}`,
  ].filter((text) => text !== "");
  return parts.length === 0 ? "" : `${capitalized(parts.join(" and "))}.`;
}

/** Each name once. */
const namesOf = (items: readonly { name: string }[]): string[] => [
  ...new Set(items.map(({ name }) => name)),
];

const clause = (names: readonly string[], says: Forms): string =>
  names.length === 0 ? "" : `${listed(names)} ${plural(names.length, says)}`;

/** Providers or platforms in trouble, a clause for each state. */
const troubleOf = (items: readonly Named[]): string[] =>
  (["Down", "Degraded"] as const).map((state) =>
    clause(namesOf(items.filter((item) => item.state === state)), SAYS[state]),
  );

/** Components in one state by name, or counted where the names don't fit or two in trouble share one. */
function componentsIn(state: State, components: readonly Component[], says: Forms): string {
  const those = components.filter((item) => item.state === state);
  const troubled = components.filter((item) => item.state !== "Operational");
  const isShared = ({ name }: Component) =>
    troubled.filter((item) => item.name === name).length > 1;
  return those.length > MOST_NAMES || those.some(isShared)
    ? counted(those.length, components.length, says)
    : clause(namesOf(those), says);
}

const counted = (count: number, total: number, says: Forms): string =>
  count === 0 ? "" : `${shareOf(count, total)} components ${plural(count, says)}`;

/** A sentence for each clause that says something. */
const sentences = (clauses: readonly string[]): string[] =>
  clauses.filter((text) => text !== "").map((text) => `${text}.`);

/** "Three of four", or "Both" or "All four" once it's all of them. */
function shareOf(part: number, total: number): string {
  if (part < total) return `${capitalized(inWords(part))} of ${inWords(total)}`;
  return total === 2 ? "Both" : `All ${inWords(total)}`;
}

const minutes = (count: number): string => ageText(count, plural(count, ["minute", "minutes"]));

export const plural = (count: number, [one, many]: Forms): string => (count === 1 ? one : many);

export const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Names in a row, such as "A, B and C". */
export function listed(names: readonly string[]): string {
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}
