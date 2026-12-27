import type { ConsolePage } from "../../pages/console.ts";
import { COPY } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";
import { themeKeys } from "../parts/frame.ts";
import { LOOK_PICTURES } from "../parts/look-pictures.ts";

const { console: WORDS } = COPY;

interface Section {
  id: string;
  heading: string;
  content: Html;
}

/** The whole operations console, with a link to the public site. */
export function operationsConsole(page: ConsolePage, site: string): Html {
  const sections: readonly Section[] = [
    { id: "look", heading: WORDS.look.heading, content: look(page.look) },
  ];
  return html` <a class="skip" href="#content">${COPY.skip}</a>
    <header class="bar">
      <div class="bar-in">
        <p class="brand">
          ${logo}<span class="brand-name">${WORDS.name}</span
          ><span class="pill">${WORDS.door}</span>
        </p>
        <a class="key" href="${site}">${WORDS.site}</a>
        ${themeKeys}
      </div>
    </header>
    <main id="content" tabindex="-1">
      <div class="wrap console">
        <nav class="console-menu" aria-label="${WORDS.menu}">
          <ul>
            ${sections.map(({ id, heading }) => html`<li><a href="#${id}">${heading}</a></li>`)}
          </ul>
        </nav>
        <div class="console-in">
          <h1>${WORDS.name}</h1>
          ${sections.map(section)}
        </div>
      </div>
    </main>`;
}

const logo = html`<svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
  <rect class="logo-ring" x="3" y="3" width="22" height="22" rx="7" />
  <circle class="logo-provider" cx="14" cy="14" r="3" />
</svg>`;

const section = ({ id, heading, content }: Section): Html =>
  html`<section id="${id}" class="card console-section" aria-labelledby="${id}-name">
    <h2 id="${id}-name">${heading}</h2>
    ${content}
  </section>`;

const look = ({ choices, confirmation, lastChange }: ConsolePage["look"]): Html =>
  html`<p id="look-line">${WORDS.look.lead}</p>
    <form method="post" action="/look" autocomplete="off">
      <div
        class="look-choices"
        role="radiogroup"
        aria-labelledby="look-name"
        aria-describedby="look-line"
      >
        ${choices.map(
          ({ id, name, on }) =>
            html`<label class="look-choice">
              ${LOOK_PICTURES[id]}
              <input type="radio" name="look" value="${id}" ${on && html`checked`} />
              <span>${name}</span>
            </label>`,
        )}
      </div>
      ${saveKey}
    </form>
    <p class="confirmation" role="status">${confirmation}</p>
    ${lastChange !== "" && html`<p class="meta">${lastChange}</p>`}`;

/** Sends a form for a reader whose browser runs no script. */
const saveKey = html`<button class="key unscripted" type="submit">${WORDS.save}</button>`;
