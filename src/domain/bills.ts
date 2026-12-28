import { each, number, parseJson, record, ShapeError, text, time, type Fields } from "./shape.ts";
import { DOLLAR } from "./spending.ts";

/** What a provider billed. */
export interface Bill {
  /** The amount of each day (UTC) that the bill names, in billionths of a dollar. */
  days: ReadonlyMap<string, number>;
  /** How far the amounts reach, where the bill says so. */
  asOf?: string;
}

type Amount = readonly [day: string, nanos: number];

/** Reads OpenAI's `/v1/organization/costs`, which has a bucket for each day. */
export function readOpenAiCosts(body: string): Bill {
  const { data, has_more } = answerIn(body);
  refuseMorePages(has_more);
  const amounts = each(data, "data", ({ start_time, results }, place) => {
    const start = new Date(number(start_time, `${place}.start_time`) * 1_000);
    return each(results, `${place}.results`, ({ amount }, at): Amount => {
      const { value, currency } = record(amount, `${at}.amount`);
      return [start.toISOString().slice(0, 10), nanosOf(value, currency, `${at}.amount`)];
    });
  });
  return { days: byDay(amounts.flat()) };
}

/** Reads Anthropic's `/v1/organizations/analytics/cost`, which gives cents as text, and no time without data. */
export function readAnthropicCosts(body: string): Bill {
  const { data, has_more, data_refreshed_at } = answerIn(body);
  refuseMorePages(has_more);
  const amounts = each(data, "data", ({ starting_at, cost }, place): Amount => {
    const { amount, currency } = record(cost, `${place}.cost`);
    const cents = Number(text(amount, `${place}.cost.amount`));
    return [dayOf(starting_at, place), nanosOf(cents / 100, currency, `${place}.cost`)];
  });
  const days = byDay(amounts);
  if (days.size === 0 && data_refreshed_at === null) return { days };
  return { days, asOf: time(data_refreshed_at, "data_refreshed_at") };
}

/** Reads the usage of a SpaceXSI team, measured in dollars by the day. */
export function readSpaceXsiUsage(body: string): Bill {
  const { timeSeries, limitReached = false } = answerIn(body);
  if (limitReached !== false) throw new ShapeError("The answer holds only a part.");
  const amounts = each(timeSeries, "timeSeries", ({ dataPoints }, place) =>
    each(dataPoints, `${place}.dataPoints`, ({ timestamp, values }, at): Amount => [
      dayOf(timestamp, at),
      nanosOf(Array.isArray(values) ? values[0] : undefined, "usd", at),
    ]),
  );
  return { days: byDay(amounts.flat()) };
}

/** Reads what Workers AI costs from Cloudflare's `/billable-usage`, which has a row for each service and day. */
export function readCloudflareUsage(body: string): Bill {
  const { success, result } = answerIn(body);
  if (success !== true) throw new ShapeError("The answer reports a failure.");
  const amounts = each(result, "result", (row, place): Amount[] => {
    const names = [row["ServiceName"], row["ServiceFamilyName"]];
    if (!names.some((name) => typeof name === "string" && name.includes("Workers AI"))) return [];
    const { ChargePeriodStart: start, ContractedCost: cost, BillingCurrency: currency } = row;
    return [[dayOf(start, place), nanosOf(cost, currency, place)]];
  });
  return { days: byDay(amounts.flat()) };
}

const answerIn = (body: string): Fields => record(parseJson(body), "The answer");

function refuseMorePages(more: unknown): void {
  if (more !== false) throw new ShapeError("The answer has more pages.");
}

const dayOf = (moment: unknown, place: string): string => time(moment, place).slice(0, 10);

function nanosOf(dollars: unknown, currency: unknown, place: string): number {
  if (text(currency, place).toLowerCase() !== "usd") {
    throw new ShapeError(`${place} isn't in US dollars.`);
  }
  return Math.round(number(dollars, place) * DOLLAR);
}

/** Adds up what each day cost. A refund takes away no more than its own day. */
function byDay(amounts: readonly Amount[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const [day, nanos] of amounts) days.set(day, (days.get(day) ?? 0) + nanos);
  for (const [day, nanos] of days) {
    if (!Number.isSafeInteger(nanos)) throw new ShapeError(`The amount of ${day} is out of range.`);
    days.set(day, Math.max(0, nanos));
  }
  return days;
}
