import { COPY } from "../../pages/copy.ts";
import type { Month } from "../../pages/month.ts";
import { html, type Html } from "../html.ts";
import { hatch, hatchOf, stateClass, tenth } from "../marks.ts";

/** The width of a day in the drawing, and of its mark. */
const DAY = 20;
const MARK = 15.6;

/** A strip of chart paper with a mark for each of the last 30 days. */
export function tape({ availability, days, dates, text }: Month): Html {
  const middle = (day: number) => ((day + 0.5) / days.length) * 100;
  return html` <div class="sheet tape">
    <div class="holes" aria-hidden="true"></div>
    <p class="tape-head">
      <b class="mono">${availability}</b><span>${COPY.detail.availability}</span>
    </p>
    <svg
      class="tape-days mark"
      viewBox="0 0 ${days.length * DAY} 44"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      ${days.map((state, day) => {
        // A day without trouble gets a shorter mark, so that trouble also shows without its colour.
        const top = state === "Degraded" || state === "Down" ? 0 : 16;
        const place = html`x="${tenth(day * DAY)}" y="${top}" width="${MARK}" height="${44 - top}"`;
        return html`<rect class="${stateClass(state)}" ${place} />${hatch(hatchOf(state), place)}`;
      })}
    </svg>
    <svg class="tape-dates mono" width="100%" height="20" aria-hidden="true">
      ${dates.map(({ day, text: date }) => {
        const anchor = day < 2 ? "start" : day > days.length - 3 ? "end" : "middle";
        const x = anchor === "start" ? 0 : anchor === "end" ? 100 : middle(day);
        return html`<text x="${tenth(x)}%" y="15" text-anchor="${anchor}">${date}</text>`;
      })}
    </svg>
    <p class="sr-only">${text}</p>
  </div>`;
}
