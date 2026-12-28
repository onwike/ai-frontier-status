import { COPY } from "../../pages/copy.ts";
import type { ProvidersPage } from "../../pages/providers.ts";
import { html, type Html } from "../html.ts";
import { atRisk, stateLine } from "../marks.ts";
import { providers as shared, type Product } from "../parts/providers.ts";

export const providers = (page: ProvidersPage): Html =>
  shared(
    page,
    ({ id, code, name, state, count, products }) =>
      html`<div class="card-head">
          <span class="tile mono" aria-hidden="true">${code}</span>
          <h2 class="name">${name}</h2>
          ${stateLine(state)}
        </div>
        <p class="mono meta">${count}</p>
        <ul class="provider-products">
          ${products.map(line)}
        </ul>
        <a class="key" href="/${id}" aria-label="${COPY.detailsFor(name)}">${COPY.details}</a>`,
  );

const line = ({ href, name, kind, dependsOn, state, atRisk: isAtRisk }: Product): Html =>
  html`<li>
    <a class="name" href="${href}">${name}</a>
    ${isAtRisk && atRisk} ${stateLine(state)}
    <p class="meta">${kind}${dependsOn !== "" && ` · ${dependsOn}`}</p>
  </li>`;
