import type { State } from "../../src/domain/state.ts";
import { LETTERS, SLOT_MS, type PageData, type Stretch } from "../../src/pages/data.ts";
import type { Reader } from "../../src/pages/time.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A time on Thursday, December 17, 2026, in New York. */
export const at = (hour: number, minute = 0, second = 0): Date =>
  new Date(Date.UTC(2026, 11, 17, hour + 5, minute, second));

/** Shortly after the poll of 1:30 PM. */
export const READER: Reader = { now: at(13, 31, 20), zone: "America/New_York" };

type Trouble = "Degraded" | "Down";

interface Sample {
  /** Products and parts in trouble, and since when. Whoever they belong to is in trouble with them. */
  trouble?: Record<string, readonly [Trouble, Date]>;
  /** Status pages that nobody could read since the given time. */
  silent?: Record<string, Date>;
  /** What a status page wrote about the trouble of a product or a part. */
  told?: Record<string, PageData["notices"][string]>;
  /** What each product's probes answered last. */
  answers?: Record<string, { status: number; headers: Record<string, string> } | null>;
  more?: Partial<PageData>;
}

const { pages, providers, platforms } = SEED_CATALOG;
const TRACKED = [
  ...providers.flatMap(({ id, products }) =>
    products.map((product) => ({ owner: id, reference: `${id}/${product.id}`, item: product })),
  ),
  ...platforms.flatMap(({ id, parts }) =>
    parts.map((part) => ({ owner: id, reference: `${id}/${part.id}`, item: part })),
  ),
];

/** The page data of a board on which everything works, apart from what the test changes. */
export function sample(
  { trouble = {}, silent = {}, told = {}, answers = {}, more = {} }: Sample = {},
  now = READER.now,
): PageData {
  const slot = Math.floor(now.getTime() / SLOT_MS) * SLOT_MS;
  const polledAt = new Date(slot + 39_000).toISOString();
  const slots = slotsOf(trouble, silent, slot);
  const references = Object.entries(slots.states).flatMap(([reference, letters]) =>
    letters.startsWith(LETTERS["Not listed"]) ? [] : [reference],
  );
  return {
    catalog: SEED_CATALOG,
    polledAt,
    readings: readingsOf(trouble, silent, polledAt),
    summaries: {},
    slots,
    probes: Object.fromEntries(
      probed().map((reference) => {
        const answer = answers[reference];
        const result = answer === undefined ? { status: 200, headers: {} } : answer;
        const at = new Date(slot + MINUTE).toISOString();
        const latest = { at, results: [result, result, result] };
        return [reference, { latest, asked: 8_640, answered: 8_638 }];
      }),
    ),
    hours: Object.fromEntries(
      // Nobody reports on a product without components, so it has no figures.
      references.map((reference) => [reference, hoursOf(troubleOf(reference, trouble), now)]),
    ),
    days: finishedDays(now),
    incidents: Object.entries(trouble)
      .flatMap(([reference, [worst, since]]) =>
        [reference, reference.split("/")[0] ?? ""].map((name) => ({
          reference: name,
          openedAt: since.toISOString(),
          closedAt: null,
          worst,
          ...(told[reference] && { told: { title: told[reference].title, notices: [reference] } }),
        })),
      )
      .toReversed(),
    notices: told,
    ended: {},
    ...more,
  };
}

/** A quiet board on which the given status page lists the given components alone. */
export function listing(page: string, ...ids: string[]): PageData {
  const data = sample();
  const urls = pages[page]?.feeds.map(({ url }) => url) ?? [];
  const readings = Object.entries(data.readings).map(([url, reading]) => {
    if (!urls.includes(url)) return [url, reading] as const;
    const states = reading.states.filter(([id]) => ids.includes(id));
    return [url, { ...reading, states, unnamed: "Not listed" as const }] as const;
  });
  return { ...data, readings: Object.fromEntries(readings) };
}

/** The trouble of a product or a part, or the first one of a provider or a platform. */
const troubleOf = (
  reference: string,
  trouble: NonNullable<Sample["trouble"]>,
): readonly [Trouble, Date] | readonly [] =>
  trouble[reference] ??
  Object.entries(trouble).find(([one]) => one.startsWith(`${reference}/`))?.[1] ??
  [];

const probed = () =>
  providers.flatMap(({ id, products }) =>
    products.filter(({ probe }) => probe !== undefined).map((product) => `${id}/${product.id}`),
  );

/** Every component of the catalog reports normal operation, apart from the first one of what is in trouble. */
function readingsOf(
  trouble: NonNullable<Sample["trouble"]>,
  silent: NonNullable<Sample["silent"]>,
  polledAt: string,
): PageData["readings"] {
  const words = { Degraded: "Degraded", Down: "Down" } as const;
  return Object.fromEntries(
    Object.entries(pages).flatMap(([key, { feeds }]) => {
      const states = TRACKED.flatMap(({ reference, item }) =>
        item.components
          .filter(({ page = item.page }) => page === key)
          .map(({ id }, index): [string, "Operational" | Trouble] => {
            const state = index === 0 ? trouble[reference]?.[0] : undefined;
            return [id, state === undefined ? "Operational" : words[state]];
          }),
      );
      // Products can share a component, and then the trouble of one of them is theirs too.
      states.sort(([, a], [, b]) => Number(a !== "Operational") - Number(b !== "Operational"));
      const readAt = silent[key]?.toISOString() ?? polledAt;
      return feeds.map(({ url }) => [url, { readAt, states, unnamed: "Operational" as const }]);
    }),
  );
}

function slotsOf(
  trouble: NonNullable<Sample["trouble"]>,
  silent: NonNullable<Sample["silent"]>,
  last: number,
): PageData["slots"] {
  const since = last - DAY - 15 * MINUTE;
  const count = (DAY + 15 * MINUTE) / SLOT_MS + 1;
  const times = Array.from({ length: count }, (_, slot) => since + slot * SLOT_MS);
  const letters = (stateAt: (time: number) => State) =>
    times.map((time) => LETTERS[stateAt(time)]).join("");
  const stateOf = (references: readonly string[], page: string | undefined) => (time: number) => {
    const read = page === undefined ? undefined : silent[page];
    if (read && time > read.getTime() + 15 * MINUTE) return "Unknown";
    const found = references.flatMap((reference) => {
      const [state, from] = trouble[reference] ?? [];
      return state && from && from.getTime() <= time ? [state] : [];
    });
    return found.includes("Down") ? "Down" : (found[0] ?? "Operational");
  };
  const owners = [...providers, ...platforms].map(({ id }) => {
    const own = TRACKED.filter(({ owner }) => owner === id);
    const references = own.map(({ reference }) => reference);
    return [id, letters(stateOf(references, own[0]?.item.page))] as const;
  });
  const items = TRACKED.map(({ reference, item }) => {
    const state = item.components.length === 0 ? () => "Not listed" as const : null;
    return [reference, letters(state ?? stateOf([reference], item.page))] as const;
  });
  return {
    since: new Date(since).toISOString(),
    states: Object.fromEntries([...owners, ...items]),
    // 300 ms on average, a little more or less each time
    responses: Object.fromEntries(
      probed().map((reference) => [reference, times.map((_, slot) => 290 + (slot % 3) * 10)]),
    ),
  };
}

/** The finished hours of the last 31 days: before the trouble, the one in which it began, and since. */
function hoursOf(
  [state, since]: ReturnType<typeof troubleOf>,
  now: Date,
): PageData["hours"][string] {
  const end = Math.floor(now.getTime() / HOUR) * HOUR;
  const began = since?.getTime() ?? end;
  const first = Math.floor(began / HOUR) * HOUR;
  const run = (from: number, to: number, normal: number) => ({
    from: new Date(from).toISOString(),
    hours: (Math.min(to, end) - from) / HOUR,
    normal,
    down: state === "Down" ? HOUR - normal : 0,
    known: HOUR,
  });
  return [
    run(end - 31 * DAY, first, HOUR),
    run(first, first + HOUR, began - first),
    run(first + HOUR, end, 0),
  ].filter(({ hours }) => hours > 0);
}

/** All providers together, without any trouble. */
const finishedDays = (now: Date): Stretch[] => {
  const today = Math.floor(now.getTime() / DAY) * DAY;
  const whole = providers.length * DAY;
  return Array.from({ length: 364 }, (_, index) => ({
    from: new Date(today - (364 - index) * DAY).toISOString(),
    normal: whole,
    down: 0,
    known: whole,
  }));
};
