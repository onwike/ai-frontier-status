import type { ConsolePage, Switch } from "../../pages/console.ts";
import { COPY } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";
import { ICONS } from "../icons.ts";
import { themeKeys } from "../parts/frame.ts";
import { LOOK_PICTURES } from "../parts/look-pictures.ts";
import { diagnostics } from "./diagnostics.ts";
import { submissions } from "./submissions.ts";

const { console: WORDS } = COPY;

interface Section {
  id: string;
  heading: string;
  /** A form with the key that stands beside the heading. */
  key?: Html;
  content: Html;
}

/** The whole operations console, with a link to the public site. */
export function operationsConsole(page: ConsolePage, site: string): Html {
  const sections: readonly Section[] = [
    { id: "look", heading: WORDS.look.heading, content: look(page.look) },
    {
      id: "submissions",
      heading: WORDS.submissions.heading,
      content: submissions(page.submissions),
    },
    {
      id: "spending",
      heading: WORDS.spending.heading,
      content: html`${amounts(page.spending)}${switches(page.switches)}`,
    },
    { id: "email", heading: WORDS.email.heading, key: testAlarmKey, content: email(page.email) },
    {
      id: "diagnostics",
      heading: WORDS.diagnostics.heading,
      content: diagnostics(page.diagnostics),
    },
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
            ${sections.map(({ id, heading }) => html`<li><a href="/#${id}">${heading}</a></li>`)}
          </ul>
        </nav>
        <div class="console-in">
          <h1>${WORDS.name}</h1>
          ${sections.filter(({ id }) => !page.isOlder || id === "submissions").map(section)}
        </div>
      </div>
    </main>`;
}

const logo = html`<svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
  <rect class="logo-ring" x="3" y="3" width="22" height="22" rx="7" />
  <circle class="logo-provider" cx="14" cy="14" r="3" />
</svg>`;

const section = ({ id, heading, key, content }: Section): Html =>
  html`<section id="${id}" class="card console-section" aria-labelledby="${id}-name" tabindex="-1">
    <div class="console-head">
      <h2 id="${id}-name">${heading}</h2>
      ${key}
    </div>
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

const amounts = ({ spent, limit, range }: ConsolePage["spending"]): Html =>
  html`<dl class="amounts">
    <div>
      <dt>${WORDS.spending.spent}</dt>
      <dd>${spent}</dd>
    </div>
    <div>
      <dt><label for="dollars">${WORDS.spending.limit}</label></dt>
      <dd>
        <form id="monthly-limit" method="post" action="/monthly-limit" autocomplete="off">
          $<input
            id="dollars"
            type="number"
            name="dollars"
            min="${range.min}"
            max="${range.max}"
            value="${limit}"
            required
          />
          <button class="key" type="submit">${WORDS.save}</button>
        </form>
      </dd>
    </div>
  </dl>`;

const switches = (all: readonly Switch[]): Html =>
  html`<h3>${WORDS.spending.switches}</h3>
    <ul class="switches">
      ${all.map(
        ({ id, name, text, on, locked }) =>
          html`<li id="${id}">
            <div>
              <p id="${id}-name" class="switch-name">${name}</p>
              <p id="${id}-line" class="meta">${text}</p>
            </div>
            <form method="post" action="/${id}">
              <input type="hidden" name="on" value="${String(!on)}" />
              <button
                class="switch operational"
                type="submit"
                role="switch"
                aria-checked="${String(on)}"
                aria-labelledby="${id}-name"
                aria-describedby="${id}-line"
                ${locked && html`disabled`}
              >
                ${locked && ICONS.lock}
              </button>
            </form>
          </li>`,
      )}
    </ul>`;

const testAlarmKey = html`<form id="test-alarm" method="post" action="/test-alarm">
  <button class="key" type="submit">${WORDS.email.sendTest}</button>
</form>`;

const email = ({
  testAlarm,
  rules,
  digestHours,
  sent,
  limit,
  line,
  budgets,
  lastPing,
}: ConsolePage["email"]): Html =>
  html`<p class="confirmation" role="status">${testAlarm}</p>
    <p>${rules}</p>
    <form
      id="digest-hour"
      class="digest-hour"
      method="post"
      action="/digest-hour"
      autocomplete="off"
    >
      <label>
        ${WORDS.email.digest}
        <select name="hour">
          ${digestHours.map(
            ({ hour, name, on }) =>
              html`<option value="${hour}" ${on && html`selected`}>${name}</option>`,
          )}
        </select>
      </label>
      ${saveKey}
    </form>
    <div class="sent">
      <svg class="meter" viewBox="0 0 ${limit} 10" preserveAspectRatio="none" aria-hidden="true">
        <rect width="${sent}" height="10" />
      </svg>
      <p class="mono">${line}</p>
    </div>
    <table>
      <thead>
        <tr>
          ${WORDS.email.columns.map((name) => html`<th scope="col">${name}</th>`)}
        </tr>
      </thead>
      <tbody>
        ${budgets.map(({ budget, classes }) =>
          classes.map(
            ({ name, sent: count }, index) =>
              html`<tr>
                <th scope="row">${name}</th>
                <td>${count}</td>
                ${index === 0 && html`<td ${classes.length > 1 && html`rowspan="${classes.length}"`}>${budget}</td>`}
              </tr>`,
          ),
        )}
      </tbody>
    </table>
    ${lastPing !== "" && html`<p>${lastPing}</p>`}`;

/** Sends a form for a reader whose browser runs no script. */
const saveKey = html`<button class="key unscripted" type="submit">${WORDS.save}</button>`;
