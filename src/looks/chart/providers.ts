import { COPY } from "../../pages/copy.ts";
import type { ProvidersPage } from "../../pages/providers.ts";
import { html, type Html } from "../html.ts";
import { atRisk, stateLine } from "../marks.ts";
import { providers as shared, type Product } from "../parts/providers.ts";

export const providers = (page: ProvidersPage): Html =>
  shared(
    page,
    ({ id, code, name, state, count, products }) =>
      html`<div class="provider-name">
          <span class="tile large mono" aria-hidden="true">${code}</span>
          <div>
            <h2>${name}</h2>
            ${stateLine(state)}
            <p class="mono meta">${count}</p>
          </div>
          <a class="key" href="/${id}" aria-label="${COPY.detailsFor(name)}">${COPY.details}</a>
        </div>
        <ul class="provider-products">
          ${products.map(line)}
        </ul>`,
  );

const line = ({ href, name, kind, dependsOn, state, atRisk: isAtRisk }: Product): Html =>
  html`<li>
    <p>
      <a class="name" href="${href}">${name}</a>
      <span class="meta">${kind}</span>
    </p>
    <p class="provider-needs">${dependsOn}</p>
    <p class="provider-states">${stateLine(state)} ${isAtRisk && atRisk}</p>
  </li>`;
