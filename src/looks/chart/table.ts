import { COPY } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";

/** The figures behind a chart, for whoever would rather read them. */
export const behind = (
  label: string,
  heads: readonly [string, string],
  rows: readonly { time: string; value: string }[],
): Html =>
  html`<details class="behind">
    <summary>${COPY.table}</summary>
    <div class="behind-in" role="region" aria-labelledby="${label}" tabindex="0">
      <table>
        <thead>
          <tr>
            ${heads.map((head) => html`<th scope="col">${head}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${rows.map(
            ({ time, value }) =>
              html`<tr>
                <th scope="row">${time}</th>
                <td>${value}</td>
              </tr>`,
          )}
        </tbody>
      </table>
    </div>
  </details>`;
