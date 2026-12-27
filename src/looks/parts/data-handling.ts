import { COPY } from "../../pages/copy.ts";
import type { DataSection, Term } from "../../pages/data-handling.ts";
import { html, type Html } from "../html.ts";

const { data: LINES } = COPY;

export const dataHandling = (sections: readonly DataSection[]): Html =>
  html` <section class="page-head" aria-labelledby="data">
      <p class="kicker">${LINES.kicker}</p>
      <h1 id="data">${LINES.name}</h1>
      <p class="lead">${LINES.lead}</p>
    </section>
    <div class="detail">
      <nav class="sheet siblings" aria-label="${LINES.index}">
        <ul>
          ${sections.map(({ id, heading }) => html`<li><a href="#${id}">${heading}</a></li>`)}
        </ul>
      </nav>
      <div class="sheet long"><div class="long-in">${sections.map(passage)}</div></div>
    </div>`;

const passage = ({ id, heading, text = [], lists = [], rules = [] }: DataSection): Html =>
  html`<section id="${id}" class="passage" aria-labelledby="${id}-heading">
    <h2 id="${id}-heading">${heading}</h2>
    <div class="passage-in">
      ${text.map((paragraph) => html`<p>${paragraph}</p>`)}
      ${lists.map((terms) => html`<dl>${terms.map(entry)}</dl>`)}
      ${
        rules.length > 0 &&
        html`<ul class="rules">
          ${rules.map((rule) => html`<li>${rule}</li>`)}
        </ul>`
      }
    </div>
  </section>`;

const entry = ({ name, text, links = [] }: Term): Html =>
  html`<div>
    <dt>${name}</dt>
    <dd>
      ${text}
      ${links.map(
        ({ href, name: label, about }) =>
          html`<a class="name" href="${href}" aria-label="${about ? `${label}, ${about}` : label}"
            >${breakable(label)}</a
          > `,
      )}
    </dd>
  </div>`;

/** An address, with a place after each slash where a line may end. */
const breakable = (address: string) =>
  address.split(/(?<=\/)/).map((piece, index) => [index > 0 && html`<wbr />`, piece]);
