import { COPY } from "../../pages/copy.ts";
import type { ProvidersPage } from "../../pages/providers.ts";
import { html, type Html } from "../html.ts";
import { atRisk, stateClass, stateLine } from "../marks.ts";

const { providers: LINES } = COPY;

export const providers = ({ intro, providers: all }: ProvidersPage): Html =>
  html` <section class="page-head" aria-labelledby="providers">
      <p class="kicker">${LINES.kicker}</p>
      <h1 id="providers">${LINES.name}</h1>
      <p class="lead">${intro}</p>
    </section>
    <section class="sheet roll" aria-label="${LINES.list}">
      <ul class="roll-in">
        ${all.map(
          ({ id, code, name, state, count, products }) =>
            html`<li class="provider ${stateClass(state)}">
              <div class="provider-name">
                <span class="tile large mono" aria-hidden="true">${code}</span>
                <div>
                  <h2>${name}</h2>
                  ${stateLine(state)}
                  <p class="mono meta">${count}</p>
                </div>
                <a class="key" href="/${id}" aria-label="${COPY.detailsFor(name)}"
                  >${COPY.details}</a
                >
              </div>
              <ul class="provider-products">
                ${products.map(
                  (product) =>
                    html`<li>
                      <p>
                        <a class="name" href="${product.href}">${product.name}</a>
                        <span class="meta">${product.kind}</span>
                      </p>
                      <p class="provider-needs">${product.dependsOn}</p>
                      <p class="provider-states">
                        ${stateLine(product.state)} ${product.atRisk && atRisk}
                      </p>
                    </li>`,
                )}
              </ul>
            </li>`,
        )}
      </ul>
    </section>`;
