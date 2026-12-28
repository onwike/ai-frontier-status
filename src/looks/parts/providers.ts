import { COPY } from "../../pages/copy.ts";
import type { ProvidersPage } from "../../pages/providers.ts";
import { html, type Html } from "../html.ts";
import { stateClass } from "../marks.ts";

const { providers: LINES } = COPY;
type Provider = ProvidersPage["providers"][number];
export type Product = Provider["products"][number];

/** The list of all providers. A look decides what an entry looks like. */
export const providers = (
  { intro, providers: all }: ProvidersPage,
  entry: (provider: Provider) => Html,
): Html =>
  html` <section class="page-head" aria-labelledby="providers">
      <p class="kicker">${LINES.kicker}</p>
      <h1 id="providers">${LINES.name}</h1>
      <p class="lead">${intro}</p>
    </section>
    <section class="sheet long" aria-label="${LINES.list}">
      <ul class="long-in">
        ${all.map(
          (provider) =>
            html`<li class="provider ${stateClass(provider.state)}">${entry(provider)}</li>`,
        )}
      </ul>
    </section>`;
