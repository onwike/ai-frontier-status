import type { State } from "../domain/state.ts";
import { COPY } from "../pages/copy.ts";
import { html, type Html } from "./html.ts";

/** A class that gives an element the colours of a state. Not listed looks like Unknown. */
export const stateClass = (state: State | null): string =>
  state === null || state === "Not listed" ? "unknown" : state.toLowerCase();

/** A check, a warning triangle, a cross and a question mark. */
const GLYPHS: Record<string, string> = {
  operational: "M3.5 8.5l3 3 6-7",
  degraded: "M8 2.2L14.6 13.6H1.4Z M8 6.4v3.2 M8 11.7v.2",
  down: "M4 4l8 8 M12 4l-8 8",
  unknown: "M5.8 5.8a2.3 2.3 0 1 1 3.3 2.1c-.7.4-1.1.8-1.1 1.6 M8 12v.2",
};

export const glyph = (state: State): Html =>
  html`<svg class="glyph" viewBox="0 0 16 16" aria-hidden="true">
    <path d="${GLYPHS[stateClass(state)]}" />
  </svg>`;

/** A state with its sign, so that it never rests on its colour alone. */
export const stateLine = (state: State, text: string = state): Html =>
  html`<span class="state ${stateClass(state)}">${glyph(state)}${text}</span>`;

/** An exclamation mark in a circle. */
export const riskGlyph: Html = html`<svg class="glyph" viewBox="0 0 16 16" aria-hidden="true">
  <path d="M8 1.8a6.2 6.2 0 1 0 .01 0 M8 4.8v4 M8 11.2v.2" />
</svg>`;

/** Stands beside the state of a product that something else puts at risk. */
export const atRisk: Html = html`<span class="state degraded">${riskGlyph}${COPY.atRisk}</span>`;

/** The ids of the patterns that tell Degraded and Down apart without their colours. */
const HATCHES: Partial<Record<State, string>> = { Degraded: "hatch-degraded", Down: "hatch-down" };

/** The pattern that lies over a mark in this state. */
export const hatchOf = (state: State | null): string | null => {
  const id = state === null ? undefined : HATCHES[state];
  return id === undefined ? null : `url(#${id})`;
};

export const hatches: Html = html`<svg class="hatches" width="0" height="0" aria-hidden="true">
  <defs>
    <pattern
      id="hatch-degraded"
      width="4"
      height="4"
      patternUnits="userSpaceOnUse"
      patternTransform="rotate(45)"
    >
      <rect width="1.6" height="4" fill="rgba(0,0,0,0.42)" />
    </pattern>
    <pattern id="hatch-down" width="4" height="4" patternUnits="userSpaceOnUse">
      <path d="M0 0L4 4M4 0L0 4" stroke="rgba(0,0,0,0.5)" stroke-width="1.1" />
    </pattern>
  </defs>
</svg>`;

/** Joins neighbours that are the same. */
export const runsOf = <T>(values: readonly T[]): { value: T; from: number; length: number }[] =>
  values.reduce<{ value: T; from: number; length: number }[]>((runs, value, from) => {
    const last = runs.at(-1);
    if (last?.value === value) last.length += 1;
    else runs.push({ value, from, length: 1 });
    return runs;
  }, []);

/** A row of marks as one drawing, with only a line where there's no reading. */
export function strip(states: readonly (State | null)[], label: string): Html {
  return html`<svg
    class="strip mark"
    role="img"
    aria-label="${label}"
    viewBox="0 0 ${states.length} 10"
    preserveAspectRatio="none"
  >
    ${runsOf(states).map(({ value: state, from, length }) => {
      const [top, height] = state === null ? [4, 2] : [0, 10];
      const place = html`x="${from}" y="${top}" width="${length}" height="${height}"`;
      return html`<rect class="${stateClass(state)}" ${place} />${hatch(hatchOf(state), place)}`;
    })}
  </svg>`;
}

/** The pattern over a mark, or nothing for a state without one. */
export const hatch = (fill: string | null, place: Html): Html | null =>
  fill === null ? null : html`<rect ${place} fill="${fill}" />`;

/** A line in two halves, of which a look can set the second one apart. */
export const halves = ([first, second]: readonly [string, string]): Html =>
  html`${first} <span>${second}</span>`;

/** A line through the values, broken where one is missing. */
export function linePath(
  values: readonly (number | null)[],
  x: (index: number) => number,
  y: (value: number) => number,
): string {
  let pen = "M";
  return values
    .map((value, index) => {
      if (value === null) {
        pen = "M";
        return "";
      }
      // The short stroke makes a value between two gaps visible.
      const point = `${pen}${tenth(x(index))} ${tenth(y(value))}${pen === "M" ? "h0" : ""}`;
      pen = "L";
      return point;
    })
    .join("");
}

/** What lies between such a line and its base. */
export const areaPath = (
  values: readonly (number | null)[],
  x: (index: number) => number,
  y: (value: number) => number,
  base: number,
): string =>
  runsOf(values.map((value) => value !== null))
    .map(({ value: isKnown, from, length }) => {
      if (!isKnown) return "";
      const points = values
        .slice(from, from + length)
        .map((value, index) => `L${tenth(x(from + index))} ${tenth(y(value ?? 0))}`);
      return `M${tenth(x(from))} ${String(base)}${points.join("")}V${String(base)}Z`;
    })
    .join("");

export const tenth = (value: number): string => String(Math.round(value * 10) / 10);
