import { COPY } from "../../pages/copy.ts";
import type { EngineeringPage } from "../../pages/engineering.ts";
import { html, type Html } from "../html.ts";
import { halves, stateClass } from "../marks.ts";
import { figure } from "./figures.ts";
import { table } from "./table.ts";

const { gates: LINES } = COPY.engineering;

/** The gates that code passes on its way to the site, as a picture and in a table. */
export const release = ({ heading, all }: NonNullable<EngineeringPage["gates"]>): Html =>
  html`<div class="section-head">
      <h2>${halves(heading)}</h2>
    </div>
    <div class="block gates">
      <ol class="${stateClass("Operational")}">
        ${all.map(({ mark, name, result }) => html`<li>${step(mark, name, figure(result))}</li>`)}
      </ol>
      <div>${step(LINES.release.mark, LINES.release.name, LINES.release.result)}</div>
    </div>
    <div class="block">
      ${table(
        heading.join(" "),
        LINES.columns,
        all.map(({ check, result, proves }) => [
          check,
          html`<span class="mono">${figure(result)}</span>`,
          proves,
        ]),
      )}
    </div>`;

const step = (mark: string, name: string, result: string | Html): Html =>
  html`<span class="gate mono" aria-hidden="true">${mark}</span><b>${name}</b
    ><span class="mono">${result}</span>`;
