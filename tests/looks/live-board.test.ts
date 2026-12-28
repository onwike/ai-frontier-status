import { describe, expect, test } from "vitest";
import { LOOKS } from "../../src/looks/looks.ts";
import { historyChart } from "../../src/pages/history-chart.ts";
import { liveBoard } from "../../src/pages/live-board.ts";
import { READER } from "../pages/sample.ts";
import { dataFor, scenarios } from "../pages/scenarios.ts";
import { BOTH, count, drawn } from "./drawn.ts";
import { expectWholeMarkup, wordsOf } from "./markup.ts";

describe.each(BOTH)("the Live board in the look %s", (look) => {
  describe.each(Object.keys(scenarios))("with the data of %s", (scenario) => {
    test("is whole markup without a style of its own or a value that is missing", () => {
      expectWholeMarkup(drawn(look, "/", scenario));
    });

    test("shows each provider and each platform once, with its state in words", () => {
      const page = drawn(look, "/", scenario);
      expect(count(page, /<li class="[^"]*\brow (operational|degraded|down|unknown)"/g)).toBe(8);
      expect(count(page, /<li class="[^"]*\bplatform (operational|degraded|down|unknown)"/g)).toBe(
        6,
      );
      expect(count(page, /<div class="panel" data-panel="[a-z-]+"/g)).toBe(14);
    });

    test("doesn't name the look", () => {
      expect(drawn(look, "/", scenario)).not.toMatch(/orbit|chart/i);
    });
  });

  test("gives a lower share a longer bar in the history, always inside its frame", () => {
    const quiet = dataFor("quiet");
    const board = liveBoard(quiet, READER, "1y");
    for (let lowest = 0; lowest <= 100; lowest += 1) {
      // The last 101 days go down from 100 percent, one by one, and stop at the lowest share.
      const days = quiet.days.map((day, index, { length }) => {
        const share = Math.min(100, Math.max(lowest, length - 1 - index)) / 100;
        return { ...day, normal: day.known * share, down: day.known * (1 - share) };
      });
      const history = historyChart({ ...quiet, days }, READER, "1y");
      const page = LOOKS[look]?.liveBoard({ ...board, history }).text ?? "";
      const frame = Number(/viewBox="0 0 1000 (\d+)"/.exec(page)?.[1]);
      const charts = Array.from(page.matchAll(/<path class="down" d="([^"]+)"/g), ([, path = ""]) =>
        Array.from(path.matchAll(/ 0h[\d.]+v([\d.]+)h/g), ([, height]) => Number(height)),
      );
      expect(charts.map(({ length }) => length)).toEqual(lowest === 100 ? [] : [100, 15]);
      for (const heights of charts) {
        expect(heights).toEqual(heights.toSorted((a, b) => a - b));
        expect(heights.at(-1)).toBeLessThanOrEqual(frame);
      }
      // The first bar stands for 99 percent, the next one for 98.
      const [full = []] = charts;
      expect(new Set(full).size).toBe(100 - lowest);
      const [at97 = 0, at70 = 0] = [full[99 - 97], full[99 - 70]];
      if (lowest <= 70) expect(at70 - at97).toBeGreaterThan(frame / 4);
    }
  });

  test("shows trouble that spreads in its wires, their dots and the timeline", () => {
    const page = drawn(look, "/", "cascade");
    expect(count(page, /<path class="wire troubled"/g)).toBe(3);
    expect(page).toContain('<span class="marked degraded">that depend on it report');
    expect(drawn(look)).not.toMatch(/troubled|spread-line/);
  });

  test("has a key in the hero that leads to the last cascade while nothing is in trouble", () => {
    const page = drawn(look, "/", "replay");
    const [hero = ""] = page.split("</section>");
    expect(hero).toMatch(/<a class="key" href="#spread"[^>]*>Replay the last cascade<\/a>/);
    expect(page).toContain(' id="spread"');
  });

  test("has a landmark with one heading for each of its parts, and names its lists", () => {
    const page = drawn(look, "/", "cascade");
    const [, ...parts] = page.split("<section");
    expect(parts.map((part) => count(part, /<h[12]/g))).toEqual([1, 1, 1, 1, 1, 1]);
    for (const list of ["Providers", "Cloud platforms"]) {
      expect(page).toMatch(new RegExp(`<ul class="[^"]+" aria-label="${list}">`));
    }
  });

  test("shows the word of an endpoint that answers no probe", () => {
    const page = drawn(look, "/", "limited");
    expect(page).toMatch(/<p class="no-trace ?"><span>Restricted<\/span><\/p>/);
    expect(page).toMatch(/<p class="no-trace( dashed)?"><span>Down<\/span><\/p>/);
  });

  test("keeps markup out of a name from the catalog", () => {
    const data = dataFor("quiet");
    const name = `"><script>alert(1)</script>`;
    const providers = data.catalog.providers.map((provider) => ({ ...provider, name }));
    const page = drawn(look, "/", { ...data, catalog: { ...data.catalog, providers } });
    expect(page).not.toContain("<script");
    expect(wordsOf(page)).toContain(name);
  });
});
