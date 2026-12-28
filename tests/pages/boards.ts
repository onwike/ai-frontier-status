import type { Catalog, StatusPage, Tracked } from "../../src/domain/catalog.ts";
import type { ReportedState } from "../../src/domain/state.ts";
import { LETTERS, noData, SLOT_MS, type PageData } from "../../src/pages/data.ts";
import { at, READER } from "./sample.ts";

/** How many providers a board can have, on either side of each change in how a sentence counts them. */
export const SIZES = [1, 2, 9, 10, 12];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const evidence = { url: "https://example.com/hosts", checked: "2026-12-17" };
const feedOf = (id: string) => `https://status.${id}.example.com/summary.json`;
const pageOf = (id: string): StatusPage => ({
  url: `https://status.${id}.example.com`,
  namedBy: evidence,
  feeds: [{ format: "statuspage", url: feedOf(id) }],
});
const on = (...references: string[]) => ({ on: references, evidence });

const PURPOSES: Readonly<Record<string, string>> = { c: "single sign-on", f: "directory sync" };

/** Seven platforms: the first one carries every provider, and the last one nobody. */
const platforms = Array.from("abcdefg", (letter): Catalog["platforms"][number] => {
  const id = `platform-${letter}`;
  const purpose = PURPOSES[letter];
  const part = (name: string): Tracked => ({
    id: name.toLowerCase(),
    name,
    page: id,
    components: [{ id: `${id} ${name}`, name, carries: "whole" }],
  });
  return {
    id,
    name: `Platform ${letter.toUpperCase()}`,
    code: `P${letter.toUpperCase()}`,
    ...(purpose !== undefined && { purpose }),
    parts: [part("Core"), part("Edge")],
    main: "core",
  };
});

/** Twelve providers with one to three products. The app of the last one has twelve components. */
const providers = Array.from("abcdefghijkl", (letter, index): Catalog["providers"][number] => {
  const id = `provider-${letter}`;
  const api = {
    id: "api",
    name: "API",
    kind: "Developer platform",
    page: id,
    components: [{ id: `${id} Requests`, name: "Requests", carries: "whole" as const }],
    probe: `https://api.${id}.example.com`,
    dependsOn: [on("platform-a"), ...(index < 2 ? [on("platform-e")] : [])],
  };
  const app = {
    id: "app",
    name: "App",
    kind: "Consumer app",
    page: id,
    components: Array.from("ABCDEFGHIJKL".slice(0, index + 1), (screen) => ({
      id: `${id} ${screen}`,
      name: `Screen ${screen}`,
      carries: "share" as const,
    })),
    dependsOn: [
      on("platform-b"),
      on("platform-c"),
      ...(index === 0 ? [on("platform-d"), on("platform-f")] : []),
    ],
  };
  const agent = {
    id: "agent",
    name: "Agent",
    kind: "Coding agent",
    page: id,
    components: [],
    dependsOn: [],
    hosting: { text: "Runs on in-house infrastructure.", evidence },
  };
  return {
    id,
    name: `Provider ${letter.toUpperCase()}`,
    code: `${letter}${letter}`.toUpperCase(),
    drawn: "api",
    products: [api, ...(index % 3 === 1 ? [] : [app]), ...(index % 3 === 2 ? [agent] : [])],
  };
});

/** What a status page reports about products such as "provider-a/api" and parts such as "platform-a/core". */
const reports =
  (degraded = /^$/, down = /^$/) =>
  (reference: string): ReportedState =>
    down.test(reference) ? "Down" : degraded.test(reference) ? "Degraded" : "Operational";

/** The states that the pages tell apart. */
export const STATES: Readonly<Record<string, ReturnType<typeof reports>>> = {
  "everything calm": reports(),
  "trouble at a platform": reports(/^platform-a\/edge$|\/api$/),
  "a platform that is down": reports(/\/api$/, /^platform-a\/core$/),
  "trouble at two platforms": reports(/^platform-[ab]\/edge$|^provider-/),
  "platforms in trouble alone": reports(/^platform-[ab]\/edge$/, /^platform-c\/core$/),
  "a provider in trouble alone": reports(/^provider-a\//),
  "everything down": reports(/^$/, /./),
  "every reading too old": reports(),
  "a provider that isn’t listed": reports(),
  "no poll yet": reports(),
};

/** The page data of a board with the first providers of the list, in one of the states. */
export function boardOf(size: number, state: string): PageData {
  const shown = providers.slice(0, size);
  const pages = [...shown, ...platforms].map(({ id }) => [id, pageOf(id)] as const);
  const catalog = { pages: Object.fromEntries(pages), providers: shown, platforms };
  if (state === "no poll yet") return noData(catalog, READER.now);
  const stateOf = STATES[state];
  if (stateOf === undefined) throw new Error(`There is no state ${state}.`);

  const isOld = state === "every reading too old";
  const last = Math.floor(READER.now.getTime() / SLOT_MS) * SLOT_MS;
  const readAt = new Date(isOld ? last - 20 * MINUTE : last).toISOString();
  const owners: { id: string; items: readonly Tracked[] }[] = [
    ...shown.map(({ id, products }) => ({ id, items: products })),
    ...platforms.map(({ id, parts }) => ({ id, items: parts })),
  ];
  const readings = owners.map(({ id, items }) => {
    const isListed = state !== "a provider that isn’t listed" || id !== "provider-a";
    const states = items.flatMap((item) =>
      item.components.map((one): [string, ReportedState] => [one.id, stateOf(`${id}/${item.id}`)]),
    );
    const reading = { readAt, states: isListed ? states : [], unnamed: "Not listed" as const };
    return [feedOf(id), reading] as const;
  });
  const incidents = owners.flatMap(({ id, items }) =>
    items.flatMap(({ id: item, components }) => {
      const worst = stateOf(`${id}/${item}`);
      if (worst === "Operational" || components.length === 0) return [];
      // The providers follow a platform after five minutes, or two platforms after twelve.
      const after = state === "trouble at two platforms" ? 12 : 5;
      const openedAt = at(13, id.startsWith("platform-") ? 10 : 10 + after).toISOString();
      return [`${id}/${item}`, id].map((reference) => ({
        reference,
        openedAt,
        closedAt: null,
        worst,
      }));
    }),
  );
  const references = owners.flatMap(({ id, items }) => [
    id,
    ...items.map((one) => `${id}/${one.id}`),
  ]);
  const probed = shown.map(({ id }) => `${id}/api`);
  const slots = DAY / SLOT_MS + 4;
  const answer = state === "everything down" ? null : { status: 200, headers: {} };
  const hour = { from: new Date(last - 31 * DAY - (last % HOUR)).toISOString(), hours: 31 * 24 };
  /** The same record for each of the references. */
  const each = <T>(names: readonly string[], record: T): Record<string, T> =>
    Object.fromEntries(names.map((name) => [name, record]));
  return {
    ...noData(catalog, READER.now),
    polledAt: readAt,
    readings: Object.fromEntries(readings),
    slots: {
      since: new Date(last - (slots - 1) * SLOT_MS).toISOString(),
      states: each(references, LETTERS.Operational.repeat(slots - (isOld ? 4 : 0))),
      responses: each(probed, new Array<number>(slots).fill(300)),
    },
    probes: each(probed, {
      latest: { at: readAt, results: [answer, answer, answer] },
      asked: 8_640,
      answered: 8_638,
    }),
    hours: each(references, [{ ...hour, normal: HOUR, down: 0, known: HOUR }]),
    incidents,
  };
}
