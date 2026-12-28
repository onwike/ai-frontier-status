import { html, type Html } from "./html.ts";

const icon = (size: number, paths: Html, stroke = "2"): Html =>
  html`<svg
    class="icon"
    width="${size}"
    height="${size}"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="${stroke}"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    ${paths}
  </svg>`;

export const ICONS = {
  menu: icon(16, html`<path d="M4 7h16M4 12h16M4 17h16" />`),
  pause: icon(16, html`<path d="M9 6v12M15 6v12" />`, "2.2"),
  day: icon(
    16,
    html`<circle cx="12" cy="12" r="4" /><path
        d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
      />`,
    "1.8",
  ),
  night: icon(16, html`<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />`, "1.8"),
  system: icon(
    16,
    html`<rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" />`,
    "1.8",
  ),
  search: icon(15, html`<circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />`, "2.2"),
  earlier: icon(14, html`<path d="M15 18l-6-6 6-6" />`, "2.4"),
  later: icon(14, html`<path d="M9 18l6-6-6-6" />`, "2.4"),
  lock: icon(
    14,
    html`<rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />`,
    "2.4",
  ),
} as const;
