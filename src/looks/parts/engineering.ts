import { COPY } from "../../pages/copy.ts";
import type { EngineeringPage } from "../../pages/engineering.ts";
import { html, type Html } from "../html.ts";
import { halves } from "../marks.ts";
import { flow, handling } from "./architecture.ts";

const LINES = COPY.engineering;

export function engineering({ stages, rules }: EngineeringPage): Html {
  const sections = [
    { id: "flow", name: LINES.flow.name, content: flow(stages) },
    { id: "handling", name: LINES.handling.name, content: handling(rules) },
  ];
  return html` <section class="page-head tracking" aria-labelledby="engineering">
      <div>
        <p class="kicker">${LINES.name}</p>
        <h1 id="engineering">${halves(LINES.heading)}</h1>
      </div>
    </section>
    <div class="tabs scripted">
      <div role="tablist" aria-label="${LINES.sections}">
        ${sections.map(
          ({ id, name }, index) =>
            html`<button
              id="tab-${id}"
              type="button"
              role="tab"
              aria-selected="${String(index === 0)}"
              aria-controls="${id}"
              ${index === 0 && html`data-first`}
            >
              <span class="mono" aria-hidden="true">0${index + 1}</span>${name}
            </button>`,
        )}
      </div>
    </div>
    ${sections.map(
      ({ id, content }) =>
        html`<div
          id="${id}"
          class="section"
          role="tabpanel"
          aria-labelledby="tab-${id}"
          tabindex="0"
        >
          ${content}
        </div>`,
    )}`;
}
