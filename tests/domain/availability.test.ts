import { describe, expect, test } from "vitest";
import { availability, measure } from "../../src/domain/availability.ts";
import type { State } from "../../src/domain/state.ts";

const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 26, 0, minute));

/** A reading every five minutes from minute 0, one for each state. */
const everyFiveMinutes = (...states: State[]) =>
  states.map((state, index) => ({ state, readAt: at(index * 5) }));

describe("Availability", () => {
  test("only normal operation counts as available", () => {
    const share = (state: State) => availability(everyFiveMinutes(state), at(0), at(5));
    expect(share("Operational")).toBe(1);
    expect(share("Degraded")).toBe(0);
    expect(share("Down")).toBe(0);
  });

  test("each state counts for as long as it lasted", () => {
    const history = everyFiveMinutes("Operational", "Down", "Operational", "Operational");
    expect(availability(history, at(0), at(20))).toBe(0.75);
  });

  test("the order in which the readings arrive doesn't matter", () => {
    const history = everyFiveMinutes("Operational", "Down", "Down", "Operational");
    expect(availability(history.toReversed(), at(0), at(20))).toBe(0.5);
  });

  test("time without a state counts neither as available nor as an outage", () => {
    const history = everyFiveMinutes("Operational", "Unknown", "Not listed", "Down");
    expect(availability(history, at(0), at(20))).toBe(0.5);
  });

  test("a reading holds for 15 minutes at most", () => {
    const history = [
      { state: "Operational", readAt: at(0) },
      { state: "Down", readAt: at(45) },
    ] as const;
    expect(availability(history, at(0), at(50))).toBe(0.75);
  });

  test("only the time inside the window counts", () => {
    const history = everyFiveMinutes("Down", "Operational", "Operational", "Down");
    expect(availability(history, at(5), at(15))).toBe(1);
    expect(availability(history, at(4), at(9))).toBe(0.8);
  });

  test("an outage is measured on its own", () => {
    const history = everyFiveMinutes("Operational", "Degraded", "Down", "Down");
    const minutes = (count: number) => count * 60_000;
    expect(measure(history, at(0), at(20))).toEqual({
      normal: minutes(5),
      down: minutes(10),
      known: minutes(20),
    });
  });

  test("without a reading in the window there's no figure", () => {
    expect(availability([], at(0), at(60))).toBeNull();
    expect(availability(everyFiveMinutes("Down"), at(1), at(1))).toBeNull();
    expect(availability(everyFiveMinutes("Down"), at(30), at(60))).toBeNull();
  });
});
