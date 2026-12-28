import { isFresh } from "../../domain/freshness.ts";
import { agoOf, pollLine, sinceOf } from "../../pages/time.ts";
import { all, one, root, say } from "./dom.ts";
import { morph } from "./morph.ts";

const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
const EVERY_MS = 60_000;
const RETRY_MS = 10_000;

let askedAt = Date.now();
let answeredAt = askedAt;
let lost = false;
let turns = 0;

/** Brings the page up to date with what the site sends for its address. */
async function load(show: () => void, isAsked = false): Promise<void> {
  turns += 1;
  const turn = turns;
  askedAt = Date.now();
  try {
    const response = await fetch(location.href, {
      headers: { "Time-Zone": zone, "Page-Style": filesOf(document)[0] ?? "" },
      signal: AbortSignal.timeout(EVERY_MS / 2),
    });
    // An address without a page has a page of its own that says so.
    if (!response.ok && response.status !== 404) {
      throw new Error(`The site answered ${String(response.status)}.`);
    }
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    // Another request may have followed, and then its answer counts.
    if (turn !== turns) return;
    lost = false;
    // A new version of the site has files of its own. A page with a form keeps what stands in it.
    if (filesOf(page).join() !== filesOf(document).join()) {
      if (one("[data-kept]") === null) location.reload();
      else showAge();
      return;
    }
    answeredAt = Date.now();
    morph(document.body, page.body);
    root.dataset.zone = zone;
    show();
  } catch {
    if (turn !== turns) return;
    const isNews = !lost || isAsked;
    lost = true;
    showAge();
    if (isNews) say(one("[data-lost]")?.textContent ?? "");
  } finally {
    if (turn === turns) root.classList.remove("loading");
  }
}

/** The addresses of the stylesheets and the script. The stylesheet of the look comes first. */
const filesOf = (page: Document): string[] =>
  [...page.head.querySelectorAll("link[rel=stylesheet], script[src]")].map(
    (file) => file.getAttribute("href") ?? file.getAttribute("src") ?? "",
  );

/** Loads the page again every minute while somebody can see it. */
export function keepFresh(show: () => void): void {
  const tick = () => {
    if (document.visibilityState !== "visible") return;
    showAge();
    if (Date.now() - askedAt >= (lost ? RETRY_MS : EVERY_MS)) void load(show);
  };
  setInterval(tick, 1000);
  document.addEventListener("visibilitychange", tick);
  addEventListener("online", () => void load(show));
  if (root.dataset.zone !== zone) void load(show);
}

/** Follows a link to another view of the same page without leaving the page. */
export function follow(link: HTMLAnchorElement, show: () => void): Promise<void> {
  history.replaceState(null, "", link.href);
  root.classList.add("loading");
  return load(show, true);
}

/** Shows how old the last poll is, and since when the site has been out of reach. */
export function showAge(): void {
  const reader = { now: new Date(), zone };
  let fresh = true;
  for (const line of all("[data-polled]")) {
    const polledAt = line.dataset.polled ?? "";
    fresh = isFresh(new Date(polledAt), reader.now);
    write(line, pollLine(polledAt, reader, fresh && !lost));
  }
  for (const line of all("[data-ago]")) {
    write(line, agoOf(new Date(line.dataset.ago ?? ""), reader));
  }
  for (const notice of all("[data-lost]")) {
    write(
      notice,
      (notice.dataset.lost ?? "").replace("{time}", sinceOf(new Date(answeredAt), reader)),
    );
    notice.hidden = !lost;
  }
  root.classList.toggle("lost", lost);
  root.classList.toggle("stale", lost && !fresh);
}

function write(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
