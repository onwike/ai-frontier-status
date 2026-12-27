import { expect, test } from "vitest";
import { html } from "../../src/looks/html.ts";

test("text and attributes are escaped, and markup stays as it is", () => {
  const hostile = `<img src=x onerror="alert('1')"> & more`;
  const inner = html`<b title="${hostile}">${hostile}</b>`;
  expect(html`<p>${inner}</p>`.text).toBe(
    '<p><b title="&#60;img src=x onerror=&#34;alert(&#39;1&#39;)&#34;&#62; &#38; more">&#60;img src=x onerror=&#34;alert(&#39;1&#39;)&#34;&#62; &#38; more</b></p>',
  );
});

test("lists join, numbers show, and nothing stands for what is missing", () => {
  const items = ["a", 0, null, undefined, false, [html`<i>b</i>`, "<"]] as const;
  expect(html`<p>${items}</p>`.text).toBe("<p>a0<i>b</i>&#60;</p>");
  expect(html``.text).toBe("");
});
