import type { Detail } from "../../pages/detail.ts";
import { html, type Html } from "../html.ts";
import { stateClass } from "../marks.ts";
import { head, sections, siblings, type Diagram } from "../parts/detail.ts";
import { tape } from "./tape.ts";

export const detail = (page: Detail): Html =>
  html` ${head(page, tape(page.month))}
    <div class="detail">
      ${siblings(page)}
      <div class="detail-in">${sections(page, wires)}</div>
    </div>`;

/** The height of a row in the drawing of the wires. The rows all have the same one. */
const ROW = 56;

/** Wires from what the page is about to the rows beside them. */
const wires: Diagram = ({ code, platform, state }, ends) => {
  const height = ends.length * ROW;
  return html`<span
      class="tile large mono ${stateClass(state)} ${platform && "round"}"
      aria-hidden="true"
      >${code}</span
    >
    <svg
      class="needs-wires"
      viewBox="0 0 72 ${height}"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      ${ends.map(({ troubled }, row) => {
        const y = row * ROW + ROW / 2;
        return html`<path
          class="wire ${troubled && "troubled"}"
          d="M0 ${height / 2} C34 ${height / 2} 32 ${y} 72 ${y}"
        />`;
      })}
    </svg>`;
};
