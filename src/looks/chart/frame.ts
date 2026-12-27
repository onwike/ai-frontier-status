import { COPY } from "../../pages/copy.ts";
import type { Frame } from "../../pages/frame.ts";
import { html, type Html } from "../html.ts";
import { ICONS } from "../icons.ts";
import { hatches, stateClass } from "../marks.ts";

export const frame = (page: Frame, content: Html): Html =>
  html` <a class="skip" href="#content">${COPY.skip}</a>
    ${hatches} ${bar(page)}
    <main id="content" tabindex="-1">
      <div class="wrap">
        <p class="notice unknown" data-lost="${COPY.lost}" hidden></p>
        ${content}
      </div>
    </main>
    <p class="sr-only" role="status" data-status></p>
    ${search(page)} ${foot(page)}`;

/** A sheet of chart paper with a trace on it. */
const logo = html`<svg
  class="logo"
  width="30"
  height="30"
  viewBox="0 0 30 30"
  fill="none"
  aria-hidden="true"
>
  <rect x="1" y="4" width="28" height="22" rx="3" />
  <g>
    <circle cx="4.2" cy="9" r="1.2" />
    <circle cx="4.2" cy="15" r="1.2" />
    <circle cx="4.2" cy="21" r="1.2" />
  </g>
  <path
    d="M8 18h4.5l2.2-7 3.4 10 2-6H26"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>`;

const bar = ({ navigation, poll }: Frame): Html =>
  html` <header class="bar">
    <div class="bar-in">
      <a class="brand" href="/">${logo}<span>${COPY.site}</span></a>
      <button
        class="field-key menu-key scripted"
        type="button"
        aria-expanded="false"
        aria-controls="menu"
        data-menu
      >
        ${ICONS.menu}${COPY.menu}
      </button>
      <div id="menu" class="menu">
        <nav aria-label="${COPY.mainNavigation}">
          <ul>
            ${navigation.map(
              ({ href, name, current }) =>
                html`<li>
                  <a class="nav" href="${href}" ${current && html` aria-current="${current}"`}
                    >${name}</a
                  >
                </li>`,
            )}
          </ul>
        </nav>
        <div class="tools">
          ${poll && html`<span class="live" data-polled="${poll.at}">${poll.text}</span>`}
          <button
            class="field-key scripted"
            type="button"
            aria-pressed="false"
            aria-label="${COPY.pause}"
            title="${COPY.pause}"
            data-pause
          >
            ${ICONS.pause}
          </button>
          <div class="field-keys scripted" role="group" aria-label="${COPY.theme}">
            ${(["day", "night", "system"] as const).map(
              (theme) =>
                html`<button
                  class="field-key"
                  type="button"
                  aria-pressed="${String(theme === "system")}"
                  aria-label="${COPY.themes[theme]}"
                  title="${COPY.themes[theme]}"
                  data-theme-choice="${theme}"
                >
                  ${ICONS[theme]}
                </button>`,
            )}
          </div>
        </div>
      </div>
    </div>
  </header>`;

const search = ({ search: found }: Frame): Html =>
  html` <dialog id="search" class="search" aria-label="${COPY.search.name}">
    <div class="search-in">
      <div class="search-head">
        ${ICONS.search}<input
          type="search"
          aria-label="${COPY.search.open}"
          placeholder="${COPY.search.open}"
          autocomplete="off"
          data-query
        /><button class="key" type="button" data-close>${COPY.close}</button>
      </div>
      <p class="sr-only" role="status" data-found></p>
      <ul>
        ${found.map(
          ({ href, code, name, hint, state }) =>
            html`<li data-name="${name.toLowerCase()}">
              <a class="hit ${state === null ? "page" : stateClass(state)}" href="${href}"
                ><span class="tile mono" aria-hidden="true">${code}</span
                ><span class="hit-name">${name}</span><span class="hit-hint">${hint}</span></a
              >
            </li>`,
        )}
      </ul>
      <p class="search-none" hidden data-none>${COPY.search.none}</p>
    </div>
  </dialog>`;

const foot = ({ builder, links, documents, build }: Frame): Html =>
  html` <footer class="foot">
    <div class="wrap">
      <div class="foot-top">
        <div class="foot-lines">
          <p class="foot-purpose">${COPY.purpose}</p>
          ${builder !== "" && html`<p class="foot-builder">${builder}</p>`}
        </div>
        <nav aria-label="${COPY.siteLinks}">
          <ul>
            ${links.map(({ href, name }) => html`<li><a href="${href}">${name}</a></li>`)}
          </ul>
        </nav>
      </div>
      <div class="foot-end mono">
        ${build.map((line) => html`<span>${line}</span>`)}
        <ul>
          ${documents.map(({ href, name }) => html`<li><a href="${href}">${name}</a></li>`)}
        </ul>
      </div>
    </div>
  </footer>`;
