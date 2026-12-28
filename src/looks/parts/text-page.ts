import { COPY } from "../../pages/copy.ts";
import type { Section, Term, TextPage } from "../../pages/text-page.ts";
import { html, type Html } from "../html.ts";

export const textPage = ({ name, lead, sections }: TextPage): Html =>
  html` <section class="page-head" aria-labelledby="page">
      <p class="kicker">${COPY.textPage.kicker}</p>
      <h1 id="page">${name}</h1>
      <p class="lead">${lead}</p>
    </section>
    <div class="detail">
      <nav class="sheet siblings" aria-label="${COPY.textPage.index}">
        <ul>
          ${sections.map(({ id, heading }) => html`<li><a href="#${id}">${heading}</a></li>`)}
        </ul>
      </nav>
      <div class="sheet long"><div class="long-in">${sections.map(passage)}</div></div>
    </div>`;

const passage = ({ id, heading, text = [], lists = [], rules = [], closing }: Section): Html =>
  html`<section id="${id}" class="passage" aria-labelledby="${id}-heading">
    <h2 id="${id}-heading">${heading}</h2>
    <div class="passage-in">
      ${text.map((paragraph) => html`<p>${paragraph}</p>`)}
      ${lists.map(
        ({ heading: name, terms }) =>
          html`${name && html`<h3>${name}</h3>`}
            <dl>${terms.map(entry)}</dl>`,
      )}
      ${
        rules.length > 0 &&
        html`<ul class="rules">
          ${rules.map((rule) => html`<li>${rule}</li>`)}
        </ul>`
      }
      ${closing !== undefined && html`<p>${closing}</p>`}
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

/** An address, with a place after each dot and slash where a line may end. */
const breakable = (address: string) =>
  address.split(/(?<=[./])/).map((piece, index) => [index > 0 && html`<wbr />`, piece]);
