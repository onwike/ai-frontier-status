import { STALE_AFTER_MINUTES } from "../domain/freshness.ts";
import { inWords, MOST_NAMES, type Named, type Posture, type Reach } from "../domain/posture.ts";
import { isTrouble, type State, type Trouble } from "../domain/state.ts";
import { ageText } from "./time.ts";

/** A provider or a component as the sentences speak of it. */
export interface Subject extends Named {
  /** The age of its latest reading, once the reading is too old. */
  ageMinutes: number | null;
}

/** A headline in two parts. The second one names the status, and the pages mark it. */
export interface Headline {
  lead: string;
  marked: string;
}

type Forms = readonly [one: string, many: string];

const SAYS: Record<"Operational" | "Degraded" | "Down", Forms> = {
  Operational: ["reports normal operation", "report normal operation"],
  Degraded: ["reports degraded performance", "report degraded performance"],
  Down: ["reports an outage", "report outages"],
};
/** What providers say together when some are degraded and some are down. */
const DEGRADED_OR_DOWN = "report degraded performance or an outage";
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
    const [theirs = state, other] = new Set(spread.providers.map((provider) => provider.state));
    if (theirs === state && other === undefined) {
      return { lead: `${name} and ${many}`, marked: `${depend} ${SAYS[state][1]}.` };
    }
    const says = other === undefined ? plural(reached, SAYS[theirs]) : DEGRADED_OR_DOWN;
    return { lead: `${name} ${SAYS[state][0]}, and ${many}`, marked: `${depend} ${says}.` };
  }
  const total = providers.length;
  const normal = providers.filter(({ state }) => state === "Operational").length;
  const says = plural(normal, SAYS.Operational);
  if (normal === 0) return { lead: "No provider", marked: `${SAYS.Operational[0]}.` };
  if (total === 1) return { lead: "One provider", marked: `${says}.` };
  return { lead: shareOf(normal, total), marked: `providers ${says}.` };
}

/** Every provider by name, with a sentence for each state. */
export function overview(providers: readonly Subject[]): { state: State; text: string }[] {
  const named = (state: keyof typeof SAYS): string[] => [
    clause(namesOf(providers.filter((provider) => provider.state === state)), SAYS[state]),
  ];
  const told: [State, string[]][] = [
    ["Down", named("Down")],
    ["Degraded", named("Degraded")],
    ["Unknown", agesOf(providers)],
    ["Operational", named("Operational")],
  ];
  return told.flatMap(([state, clauses]) => sentences(clauses).map((text) => ({ state, text })));
}

/** "Three providers report issues." A provider without a reading comes in a sentence of its own. */
export function issueCount(states: readonly State[]): string {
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
export function providerStatus(state: State, components: readonly Subject[]): string {
  const listed = components.filter((item) => item.state !== "Not listed");
  const all = (wanted: State) => listed.filter((item) => item.state === wanted);
  const [down, normal] = [all("Down"), all("Operational")];
  if (listed.every((item) => item.state === "Unknown")) {
    const ages = listed.flatMap(({ ageMinutes }) => ageMinutes ?? []);
    return ages.length === 0 ? state : `The latest reading is ${minutesOld(Math.min(...ages))}.`;
  }
  return sentences([
    namedOrCounted(down, listed.length, IS_DOWN),
    // Two components can share a name, and then the worse state of the two counts.
    namedOrCounted(
      all("Degraded"),
      listed.length,
      SAYS.Degraded,
      down.length > MOST_NAMES ? [] : namesOf(down),
    ),
    ...agesOf(listed),
    normal.length === listed.length && normal.length <= 2
      ? clause(namesOf(normal), SAYS.Operational)
      : counted(normal.length, listed.length, SAYS.Operational),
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

/** The age of the latest reading, for each of them that is Unknown and has had one. */
const agesOf = (items: readonly Subject[]): string[] =>
  items.flatMap(({ name, state, ageMinutes }) =>
    state === "Unknown" && ageMinutes !== null
      ? [`${name}’s latest reading is ${minutesOld(ageMinutes)}`]
      : [],
  );

/** Providers or platforms in trouble, a clause for each state. */
const troubleOf = (items: readonly Named[]): string[] =>
  (["Down", "Degraded"] as const).map((state) =>
    clause(namesOf(items.filter((item) => item.state === state)), SAYS[state]),
  );

/** Components in one state by name, or counted where the names don't fit or two in trouble share one. */
function componentsIn(state: State, components: readonly Named[], says: Forms): string {
  const those = components.filter((item) => item.state === state);
  const troubled = components.filter((item) => item.state !== "Operational");
  const isShared = ({ name }: Named) => troubled.filter((item) => item.name === name).length > 1;
  return those.length > MOST_NAMES || those.some(isShared)
    ? counted(those.length, components.length, says)
    : clause(namesOf(those), says);
}

/** Components by name, without the names already said, or by number once there are more than three. */
const namedOrCounted = (
  components: readonly Named[],
  total: number,
  says: Forms,
  said: readonly string[] = [],
): string =>
  components.length > MOST_NAMES
    ? counted(components.length, total, says)
    : clause(
        namesOf(components).filter((name) => !said.includes(name)),
        says,
      );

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

/** "22 minutes old", and "3 h 20 min old" from two hours on */
const minutesOld = (count: number): string => `${ageText(count, "minutes")} old`;

export const plural = (count: number, [one, many]: Forms): string => (count === 1 ? one : many);

export const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Names in a row, such as "A, B and C". */
export function listed(names: readonly string[]): string {
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}
