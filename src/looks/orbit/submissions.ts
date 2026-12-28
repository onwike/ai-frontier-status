import type { ConsolePage } from "../../pages/console.ts";
import { COPY } from "../../pages/copy.ts";
import type { ShownSubmission } from "../../pages/submissions.ts";
import { html, type Html } from "../html.ts";
import { entries } from "./diagnostics.ts";

const { submissions: WORDS } = COPY.console;

/** What visitors wrote into the contact form, and the requests without a message. */
export const submissions = ({ note, items, older, requests }: ConsolePage["submissions"]): Html =>
  html`${note !== "" && html`<p>${note}</p>`}
  ${
    items.length > 0 &&
    html`<ul class="submissions">
      ${items.map(submission)}
    </ul>`
  }
  ${older !== null && html`<p><a class="key" href="${older}">${WORDS.older}</a></p>`}
  ${requests && entries(requests)}`;

const submission = ({ id, subject, when, details, text, reply, remove }: ShownSubmission): Html =>
  html`<li id="submission-${id}">
    <div class="submission-head">
      <h3>${subject}</h3>
      <p class="mono">${when}</p>
    </div>
    <dl>
      ${details.map(
        ([name, value]) =>
          html`<dt>${name}</dt>
            <dd>${value}</dd>`,
      )}
    </dl>
    ${text !== "" && html`<p class="submission-text">${text}</p>`}
    <div class="submission-keys">
      ${reply && html`<a class="key" href="${reply.address}" aria-label="${reply.label}">${WORDS.reply}</a>`}
      <details>
        <summary class="key" aria-label="${remove}">${WORDS.delete}</summary>
        <form method="post" action="/submissions/delete">
          <input type="hidden" name="id" value="${id}" />
          <button class="key down" type="submit">${remove}</button>
        </form>
      </details>
    </div>
  </li>`;
