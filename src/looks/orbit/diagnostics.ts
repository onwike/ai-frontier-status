import type { ConsolePage, Table } from "../../pages/console.ts";
import { html, type Html } from "../html.ts";

/** A table for each kind of entry. */
export const diagnostics = ({ note, tables }: ConsolePage["diagnostics"]): Html =>
  html`${note !== "" && html`<p>${note}</p>`} ${tables.map(entries)}`;

/** One table with a line for each entry. */
export const entries = ({ columns, rows }: Table): Html =>
  html`<table class="entries">
    <thead>
      <tr>
        ${columns.map((name) => html`<th scope="col">${name}</th>`)}
      </tr>
    </thead>
    <tbody>
      ${rows.map(
        ({ subject, detail, when }) =>
          html`<tr>
            <th scope="row">${subject} ${detail !== "" && html`<p class="meta">${detail}</p>`}</th>
            <td>${when}</td>
          </tr>`,
      )}
    </tbody>
  </table>`;
