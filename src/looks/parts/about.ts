import type { AboutPage } from "../../pages/about.ts";
import { COPY } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";
import { halves } from "../marks.ts";

const { about: LINES } = COPY;

export const about = ({ lead, links, me }: AboutPage): Html =>
  html` <section class="page-head about-head" aria-labelledby="about">
      <p class="kicker">${LINES.name}</p>
      <h1 id="about">${halves(LINES.heading)}</h1>
      ${lead !== "" && html`<p class="lead">${lead}</p>`}
      <ul class="page-keys">
        ${links.map(({ href, name }) => html`<li><a class="key" href="${href}">${name}</a></li>`)}
      </ul>
    </section>
    <div class="sheet about">
      ${me !== "" && passage("me", LINES.me, html`<p>${me}</p>`)}
      ${passage(
        "problem",
        LINES.problem.heading,
        html`${LINES.problem.text.map((paragraph) => html`<p>${paragraph}</p>`)}`,
      )}
      ${passage(
        "stack",
        LINES.stack.heading,
        html`<ul class="stack mono">
          ${LINES.stack.list.map((name) => html`<li>${name}</li>`)}
        </ul>`,
      )}
    </div>`;

const passage = (id: string, heading: string, content: Html): Html =>
  html`<section class="passage" aria-labelledby="${id}">
    <h2 id="${id}">${heading}</h2>
    <div class="passage-in">${content}</div>
  </section>`;
