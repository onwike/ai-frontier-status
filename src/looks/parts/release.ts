import { COPY } from "../../pages/copy.ts";
import type { Change, Covered, EngineeringPage } from "../../pages/engineering.ts";
import { html, type Html } from "../html.ts";
import { halves, stateClass } from "../marks.ts";
import { figure, line, share } from "./figures.ts";
import { table } from "./table.ts";

const { gates: LINES } = COPY.engineering;
type Gates = NonNullable<EngineeringPage["gates"]>;

/** The gates that code passes on its way to the site, as a picture and in a table. */
export const release = ({ heading, all, coverage, rules }: Gates): Html =>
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
    </div>
    ${coverage.length > 0 && html`<div class="blocks">${coverage.map(covered)}</div>`}
    ${rules.shown.length > 0 && changes(rules)}`;

const changes = ({ shown, rest }: Gates["rules"]): Html =>
  html`<div class="block">
    <h3>${LINES.rules.heading}</h3>
    <ul class="lines commits">
      ${shown.map(change)}
    </ul>
    ${
      rest.length > 0 &&
      html`<details class="rest">
        <summary><span>${COPY.detail.more(rest.length)}</span></summary>
        <ul class="lines commits">
          ${rest.map(change)}
        </ul>
      </details>`
    }
  </div>`;

const change = ({ title, commits }: Change): Html =>
  html`<li>
    <span>${title}</span
    ><span
      >${commits.map(({ name, label, href }) => html`<a href="${href}" aria-label="${label}">${name}</a>`)}</span
    >
  </li>`;

const covered = ({ name, target, share: part }: Covered): Html =>
  html`<div class="block">
    <div class="block-head">
      <h3>${name}</h3>
      <p class="mono">${line(target)}</p>
    </div>
    ${share(part)}
  </div>`;

const step = (mark: string, name: string, result: string | Html): Html =>
  html`<span class="gate mono" aria-hidden="true">${mark}</span><b>${name}</b
    ><span class="mono">${result}</span>`;
