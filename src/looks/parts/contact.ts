import { COPY } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";
import { halves } from "../marks.ts";

const { contact: LINES } = COPY;

/** The page about contact, around the part that the contact Worker gives. */
export const contact = (part: Html | null): Html =>
  html` <section class="page-head" aria-labelledby="contact">
      <p class="kicker">${LINES.name}</p>
      <h1 id="contact">${halves(LINES.heading)}</h1>
      <p class="lead">${LINES.lead}</p>
    </section>
    <div class="contact" data-kept>
      ${part ?? html`<p class="notice unknown">${LINES.missing}</p>`}
    </div>`;
