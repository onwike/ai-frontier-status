import { COPY } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";
import { ICONS } from "../icons.ts";

export const missing: Html = html` <section class="page-head" aria-labelledby="missing">
  <h1 id="missing">${COPY.missing.name}</h1>
  <p class="lead">${COPY.missing.lead}</p>
  <p class="page-keys">
    <a class="key" href="/">${COPY.liveBoard.name}</a>
    <button class="key scripted" type="button" aria-haspopup="dialog" data-search>
      ${ICONS.search}${COPY.search.open}
    </button>
  </p>
</section>`;
