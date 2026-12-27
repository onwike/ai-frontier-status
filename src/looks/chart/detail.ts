import type { Detail } from "../../pages/detail.ts";
import { html, type Html } from "../html.ts";
import { head, sections, siblings } from "../parts/detail.ts";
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
function wires({ from, entries }: NonNullable<Detail["dependencies"]>): Html {
  const height = entries.length * ROW;
  return html`<span class="tile large mono ${from.platform && "round"}" aria-hidden="true"
      >${from.code}</span
    >
    <svg
      class="needs-wires"
      viewBox="0 0 72 ${height}"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      ${entries.map(({ state }, row) => {
        const y = row * ROW + ROW / 2;
        const troubled = state === "Degraded" || state === "Down";
        return html`<path
          class="wire ${troubled && "troubled"}"
          d="M0 ${height / 2} C34 ${height / 2} 32 ${y} 72 ${y}"
        />`;
      })}
    </svg>`;
}
