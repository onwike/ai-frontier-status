import { noData, SLOT_MS, type PageData } from "../../src/pages/data.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { READER, sample } from "./sample.ts";

/** A time on the grid of the polls. */
const before = (now: Date, minutes: number): Date =>
  new Date(Math.floor(now.getTime() / SLOT_MS) * SLOT_MS - minutes * 60_000);

/** Response times that differ by product and rise and fall over the day. */
function lively(data: PageData): PageData {
  const responses = Object.fromEntries(
    Object.keys(data.slots.responses).map((reference, line) => [
      reference,
      Array.from({ length: 292 }, (_, slot) => {
        const wave = Math.sin((slot + line * 40) / 23) * 40 + Math.sin(slot * (line + 2)) * 25;
        return slot % 97 === 60 ? 640 : Math.round(170 + line * 15 + wave);
      }),
    ]),
  );
  return { ...data, slots: { ...data.slots, responses } };
}

/** The states that the design of every page covers. */
export const scenarios: Readonly<Record<string, (now: Date) => PageData>> = {
  quiet: (now) =>
    lively(sample({ more: { ended: { openai: before(now, 20_000).toISOString() } } }, now)),
  cascade: (now) =>
    lively(
      sample(
        {
          trouble: {
            "cloudflare/network": ["Degraded", before(now, 20)],
            "openai/chatgpt": ["Degraded", before(now, 15)],
            "perplexity/perplexity": ["Degraded", before(now, 15)],
            "spacexsi/grok": ["Degraded", before(now, 10)],
          },
        },
        now,
      ),
    ),
  outage: (now) =>
    lively(sample({ trouble: { "cohere/command": ["Down", before(now, 85)] } }, now)),
  stale: (now) => lively(sample({ silent: { deepseek: before(now, 21) } }, now)),
  limited: (now) =>
    lively(
      sample(
        {
          answers: {
            "openai/api": { status: 403, headers: { "cf-mitigated": "challenge" } },
            "cohere/command": null,
          },
        },
        now,
      ),
    ),
  empty: (now) => noData(SEED_CATALOG, now),
};

/** The data of a scenario, as if it had been collected just before the given time. */
export function dataFor(scenario: string, now = READER.now): PageData {
  const make = scenarios[scenario];
  if (make === undefined) throw new Error(`There is no scenario ${scenario}.`);
  return make(now);
}
