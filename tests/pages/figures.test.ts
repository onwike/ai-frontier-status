import { expect, test } from "vitest";
import {
  dayShare,
  percent,
  quartersOf,
  recordOf,
  responsesOf,
  worstIn,
} from "../../src/pages/figures.ts";
import { at, READER, sample } from "./sample.ts";

const minutes = (count: number) => count * 60_000;

test("the last day has 96 quarters of an hour, and the last one is in progress", () => {
  const quarters = quartersOf(sample(), "openai", READER);
  expect(quarters).toHaveLength(96);
  expect(quarters.map(({ from }) => from)[0]).toEqual(at(13, 45 - 24 * 60));
  expect(quarters.at(-1)).toMatchObject({ from: at(13, 30), to: READER.now, known: 80_000 });
});

test("a quarter shows the worst state in it", () => {
  const data = sample({
    trouble: { "openai/chatgpt": ["Degraded", at(13, 5)], "cohere/command": ["Down", at(13, 20)] },
  });
  const last = (reference: string) => quartersOf(data, reference, READER).slice(-3).map(worstIn);
  expect(last("openai")).toEqual(["Degraded", "Degraded", "Degraded"]);
  expect(last("cohere")).toEqual(["Operational", "Down", "Down"]);
  expect(last("meta/muse")).toEqual([null, null, null]);
});

test("the share of a day counts exactly the last 24 hours", () => {
  const data = sample({ trouble: { "openai/chatgpt": ["Degraded", at(12, 5)] } });
  expect(dayShare(data, "openai", READER)).toBeCloseTo(1 - (86 + 20 / 60) / (24 * 60), 9);
  expect(dayShare(data, "meta/muse", READER)).toBeNull();
});

test("the record measures finished hours, and after them the single readings", () => {
  const record = recordOf(sample({ trouble: { "openai/api": ["Down", at(12, 40)] } }), "openai");
  expect(record({ from: at(-24), to: at(13) })).toEqual({
    normal: minutes(37 * 60 - 20),
    down: minutes(20),
    known: minutes(37 * 60),
  });
  const known = minutes(31) + 20_000;
  expect(record({ from: at(13), to: READER.now })).toEqual({ normal: 0, down: known, known });
  expect(record({ from: at(12), to: at(14) })).toEqual({
    normal: minutes(40),
    down: minutes(65),
    known: minutes(105),
  });
  expect(record({ from: at(-40 * 24), to: at(-32 * 24) }).known).toBe(0);
});

test("the record leaves out a finished hour that a stretch cuts", () => {
  const record = recordOf(sample({ trouble: { "openai/api": ["Degraded", at(9, 40)] } }), "openai");
  expect(record({ from: at(8, 30), to: at(10, 30) })).toEqual({
    normal: minutes(40),
    down: 0,
    known: minutes(60),
  });
  expect(record({ from: at(9, 30), to: at(10, 30) }).known).toBe(0);
});

test("a share below 1 never reads 100.00%", () => {
  expect([1, 0.99999, 0.9984, 0.5743, 0].map(percent)).toEqual([
    "100.00%",
    "99.99%",
    "99.84%",
    "57.43%",
    "0.00%",
  ]);
});

test("response times give a median for each quarter and for the day", () => {
  const { slots } = sample();
  const line: (number | null)[] = Array.from({ length: 292 }, () => 200);
  line.splice(-4, 4, null, null, 610, 240);
  const responses = { ...slots.responses, "openai/api": line, "cohere/embed": [null] };
  const data = sample({ more: { slots: { ...slots, responses } } });
  const found = responsesOf(data, "openai/api", READER);
  expect(found).toMatchObject({ nominal: 200, highest: 610, latest: 240 });
  expect(found?.quarters.slice(-3)).toEqual([200, 610, 240]);
  expect(responsesOf(data, "cohere/embed", READER)).toBeNull();
  expect(responsesOf(data, "meta/muse", READER)).toBeNull();
});

test("the figures of the day leave out the checks before it", () => {
  const { slots } = sample();
  // The slots begin 15 minutes before the last 24 hours.
  const line: (number | null)[] = Array.from({ length: 292 }, (_, slot) => (slot < 4 ? 900 : null));
  line.splice(-3, 3, 200, 240, 610);
  const data = sample({ more: { slots: { ...slots, responses: { "openai/api": line } } } });
  expect(responsesOf(data, "openai/api", READER)).toMatchObject({
    nominal: 240,
    highest: 610,
    slowCount: 1,
  });
});
