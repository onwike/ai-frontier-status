import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { State } from "../../src/domain/state.ts";
import { badge } from "../../src/looks/badge.ts";
import { stateClass } from "../../src/looks/marks.ts";
import { BOTH } from "./drawn.ts";
import { compact, expectWholeMarkup, wordsOf } from "./markup.ts";

const STATES: State[] = ["Operational", "Degraded", "Down", "Unknown", "Not listed"];

describe.each(STATES)("The badge of a board that is %s", (state) => {
  const drawing = compact(badge(state).text);

  test("says so in its name and on its face", () => {
    expectWholeMarkup(drawing);
    expect(drawing).toContain(`<title>AI Frontier Status: ${state}</title>`);
    expect(wordsOf(drawing.replace(/<title>.*<\/title>/, ""))).toBe(`AI Frontier Status ${state}`);
  });

  test("ends where its word does", () => {
    const [, width] = /<svg[^>]* width="(\d+)"/.exec(drawing) ?? [];
    const [, x, length] =
      new RegExp(`<text x="(\\d+)" y="14" textLength="(\\d+)">${state}<`).exec(drawing) ?? [];
    expect(Number(x) + Number(length) + 7).toBe(Number(width));
  });

  test.each(BOTH)("has the colour that the state has by day in the look %s", (look) => {
    const styles = readFileSync(
      join(import.meta.dirname, `../../src/looks/${look}/style.css`),
      "utf8",
    );
    const [, colour] =
      new RegExp(`\\.${stateClass(state)} \\{\\s*--state: light-dark\\((#\\w+),`).exec(styles) ??
      [];
    expect(colour).toBeDefined();
    expect(drawing).toContain(`height="20" fill="${colour ?? ""}"`);
  });
});
