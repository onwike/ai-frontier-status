import { COPY } from "../../pages/copy.ts";
import type { ProvidersPage } from "../../pages/providers.ts";
import { html, type Html } from "../html.ts";
import { stateLine } from "../marks.ts";
import { productLines, providers as shared } from "../parts/providers.ts";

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
        ${productLines(products)}
        <a class="key" href="/${id}" aria-label="${COPY.detailsFor(name)}">${COPY.details}</a>`,
  );
