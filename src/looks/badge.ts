import type { Rated } from "../domain/posture.ts";
import { COPY } from "../pages/copy.ts";
import { html, type Html } from "./html.ts";

/** The colour behind each state, and the width of its word in pixels. */
const STATES: Readonly<Record<Rated, { colour: string; width: number }>> = {
  Operational: { colour: "#0a7552", width: 64 },
  Degraded: { colour: "#985600", width: 54 },
  Down: { colour: "#a3123f", width: 32 },
  Unknown: { colour: "#566174", width: 52 },
  "Not listed": { colour: "#566174", width: 53 },
};
const NAME_WIDTH = 99;
const PADDING = 7;

/** The site's name and the state of the board, small enough for a README. */
export function badge(state: Rated): Html {
  const { colour, width } = STATES[state];
  const left = NAME_WIDTH + 2 * PADDING;
  const right = width + 2 * PADDING;
  return html`<svg
    xmlns="http://www.w3.org/2000/svg"
    width="${left + right}"
    height="20"
    role="img"
  >
    <title>${COPY.site}: ${state}</title>
    <clipPath id="corners"><rect width="${left + right}" height="20" rx="3" /></clipPath>
    <g clip-path="url(#corners)">
      <rect width="${left}" height="20" fill="#343d69" />
      <rect x="${left}" width="${right}" height="20" fill="${colour}" />
    </g>
    <g fill="#fff" font-family="Verdana, DejaVu Sans, sans-serif" font-size="11">
      <text x="${PADDING}" y="14" textLength="${NAME_WIDTH}">${COPY.site}</text>
      <text x="${left + PADDING}" y="14" textLength="${width}">${state}</text>
    </g>
  </svg>`;
}
