import { COPY } from "../../pages/copy.ts";
import { html, type Html } from "../html.ts";

/** The figures behind a chart, for whoever would rather read them. */
export const behind = (
  label: string,
  heads: readonly [string, string],
  rows: readonly { time: string; value: string | Html }[],
): Html =>
  html`<details class="behind">
    <summary>${COPY.table}</summary>
    <div class="behind-in" role="group" aria-labelledby="${label}" tabindex="0">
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

/** A table whose rows a phone shows as blocks, so every cell also carries the head of its column. */
export const table = (
  caption: string,
  heads: readonly string[],
  rows: readonly (readonly (string | Html)[])[],
): Html =>
  html`<table class="records">
    <caption class="sr-only">
      ${caption}
    </caption>
    <thead>
      <tr>
        ${heads.map((head) => html`<th scope="col">${head}</th>`)}
      </tr>
    </thead>
    <tbody>
      ${rows.map(
        ([first, ...cells]) =>
          html`<tr>
            <th scope="row">${first}</th>
            ${cells.map((cell, index) => html`<td data-head="${heads[index + 1]}">${cell}</td>`)}
          </tr>`,
      )}
    </tbody>
  </table>`;
