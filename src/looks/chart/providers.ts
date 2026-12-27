import { COPY } from "../../pages/copy.ts";
import type { ProvidersPage } from "../../pages/providers.ts";
import { html, type Html } from "../html.ts";
import { stateLine } from "../marks.ts";
import { productLines, providers as shared } from "../parts/providers.ts";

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
        ${productLines(products)}`,
  );
