import type { ConsolePage } from "../../pages/console.ts";
import { html, type Html } from "../html.ts";

/** What went wrong lately, with a table for each kind of trouble. */
export const diagnostics = ({ note, tables }: ConsolePage["diagnostics"]): Html =>
  html`${note !== "" && html`<p>${note}</p>`}
  ${tables.map(
    ({ columns, rows }) =>
      html`<table class="problems">
        <thead>
          <tr>
            ${columns.map((name) => html`<th scope="col">${name}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${rows.map(
            ({ subject, detail, when }) =>
              html`<tr>
                <th scope="row">
                  ${subject} ${detail !== "" && html`<p class="meta">${detail}</p>`}
                </th>
                <td>${when}</td>
              </tr>`,
          )}
        </tbody>
      </table>`,
  )}`;
