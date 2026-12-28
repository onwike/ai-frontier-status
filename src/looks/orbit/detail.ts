import type { Detail } from "../../pages/detail.ts";
import type { Month } from "../../pages/month.ts";
import { COPY } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";
import { areaPath, hatchOf, stateClass, tenth } from "../marks.ts";
import { head, sections, siblings, type Diagram } from "../parts/detail.ts";
import type { Area } from "../parts/probe-chart.ts";

export const detail = (page: Detail): Html =>
  html` ${head(page, ring(page.month), siblings(page))}
    <div class="detail">${sections(page, diagram, area)}</div>`;

const MIDDLE = 150;
const RADIUS = 112;
/** The gap between two days, as a share of the ring. */
const GAP = 0.006;

const sides = (turn: number): [number, number] => {
  const angle = (turn - 0.25) * 2 * Math.PI;
  return [Math.cos(angle), Math.sin(angle)];
};
const at = (radius: number, turn: number): string =>
  sides(turn)
    .map((side) => tenth(MIDDLE + radius * side))
    .join(" ");

/** The last 30 days as a ring that starts at its top, with the share of normal operation inside. */
function ring({ availability, days, dates, text }: Month): Html {
  const day = 1 / days.length;
  return html` <div class="month">
    <svg viewBox="0 0 300 300" aria-hidden="true">
      <circle class="month-edge" cx="${MIDDLE}" cy="${MIDDLE}" r="134" />
      <g class="mark">
        ${days.map((state, index) => {
          const [from, to] = [index * day + GAP / 2, (index + 1) * day - GAP / 2];
          const arc = `M${at(RADIUS, from)}A${String(RADIUS)} ${String(RADIUS)} 0 0 1 ${at(RADIUS, to)}`;
          // A day with trouble is wider, and one without a reading only a line.
          const width = state === null ? 3 : state === "Operational" ? 12 : 18;
          const pattern = hatchOf(state);
          return html`<path
              class="${stateClass(state)}"
              d="${arc}"
              stroke-width="${width}"
            />${pattern && html`<path d="${arc}" stroke="${pattern}" stroke-width="${width}" />`}`;
        })}
      </g>
      <g class="month-dates mono">
        ${dates.map(({ day: index, text: date }) => {
          const [x, y] = sides((index + 0.5) * day);
          const anchor = Math.abs(x) < 0.35 ? "middle" : x > 0 ? "start" : "end";
          return html`<text
            x="${tenth(MIDDLE + 142 * x)}"
            y="${tenth(MIDDLE + 4 + 146 * y)}"
            text-anchor="${anchor}"
          >
            ${date}
          </text>`;
        })}
      </g>
    </svg>
    <p><b class="mono">${availability}</b><span class="meta">${COPY.detail.availability}</span></p>
    <p class="sr-only">${text}</p>
  </div>`;
}

const area: Area = (...line) => html`<path class="area" d="${areaPath(...line)}" />`;

/** What the page is about, with what it depends on or what depends on it below. */
const diagram: Diagram = (from, ends) => {
  const width = Math.max(420, ends.length * 52);
  const step = width / ends.length;
  const middle = width / 2;
  const x = (index: number) => tenth((index + 0.5) * step);
  return html`<svg class="diagram" viewBox="0 0 ${width} 170" aria-hidden="true">
    ${ends.map(
      ({ troubled }, index) =>
        html`<path
          class="wire ${troubled && "troubled"}"
          d="M${middle} 40C${middle} 95 ${x(index)} 80 ${x(index)} 130"
        />`,
    )}
    <g class="${stateClass(from.state)}">${mark(from.code, String(middle), 32, from.platform)}</g>
    ${ends.map(
      ({ code, state }, index) =>
        html`<g class="${stateClass(state)}">${mark(code, x(index), 140, !from.platform)}</g>`,
    )}
  </svg>`;
};

/** A platform is a square with round corners, and anything else is a circle. */
const mark = (code: string, x: string, y: number, isPlatform: boolean): Html =>
  html`<rect
      x="${tenth(Number(x) - 20)}"
      y="${y - 20}"
      width="40"
      height="40"
      rx="${isPlatform ? 12 : 20}"
    /><text class="mono" x="${x}" y="${y + 4}" text-anchor="middle">${code}</text>`;
