import assert from "node:assert/strict";
import type { Browser } from "playwright-core";
import { isFresh } from "../src/domain/freshness.ts";
import { COPY } from "../src/pages/copy.ts";
import type { incidentData } from "../src/pages/incident-data.ts";
import { MOVED } from "../src/pages/moved.ts";
import { FILE_HEADERS, HEADERS, SITEMAP_HEADERS } from "../src/site/headers.ts";

/** Runs the checks until one fails. The lines say how each one went, and why the last one failed. */
export async function smokeTest(
  origin: string,
  browser: Browser,
): Promise<{ passed: boolean; lines: string[] }> {
  const lines: string[] = [];
  for (const [name, check] of Object.entries(CHECKS)) {
    try {
      await check(origin, browser);
      lines.push(`ok: ${name}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { passed: false, lines: [...lines, `failed: ${name}`, `  ${reason}`] };
    }
  }
  return { passed: true, lines };
}

/** What a deployed site has to do. */
const CHECKS: Readonly<Record<string, (origin: string, browser: Browser) => Promise<void>>> = {
  "robots.txt names the sitemap": async (origin) => {
    const line = `Sitemap: ${origin}/sitemap.xml`;
    const rules = await read(`${origin}/robots.txt`, "text/plain; charset=utf-8");
    assert(rules.includes(line), `The line "${line}" is missing.`);
  },
  "the badge names a state": async (origin) => {
    const badge = await read(`${origin}/badge.svg`, "image/svg+xml");
    const title = new RegExp(`<title>${COPY.site}: \\w+</title>`);
    assert(title.test(badge), "The state is missing.");
  },
  "the incidents come as JSON": async (origin) => {
    const { open, open_count } = await incidentsAt(origin);
    assert(open.length === open_count, `The count of open incidents is ${String(open_count)}.`);
  },
  "the last poll is no older than 15 minutes": async (origin) => {
    const { polled_at } = await incidentsAt(origin);
    assert(polled_at !== null, "No poll has finished.");
    assert(isFresh(new Date(polled_at), new Date()), `The last poll finished at ${polled_at}.`);
  },
  "an earlier address leads to its page": async (origin) => {
    const [from = "", to = ""] = Object.entries(MOVED)[0] ?? [];
    const answer = await ask(`${origin}${from}?range=7d`, { redirect: "manual" });
    compare(answer, 308, { ...HEADERS, Location: `${origin}${to}?range=7d` });
  },
  "an unknown address answers 404": async (origin) => {
    compare(await ask(`${origin}/nowhere`), 404, HEADERS);
  },
  "every page has its address, headers, footer and picture, and logs no error": async (
    origin,
    browser,
  ) => {
    const xml = "application/xml; charset=utf-8";
    const sitemap = await read(`${origin}/sitemap.xml`, xml, SITEMAP_HEADERS);
    const addresses = Array.from(sitemap.matchAll(/<loc>([^<]+)</g), ([, address = ""]) => address);
    assert(addresses.length > 0, "The sitemap lists no page.");
    for (const address of addresses) await visit(address, browser);
  },
};

/** Asks for an address, and waits for half a minute at most. */
async function ask(address: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(address, { ...init, signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    // The cause holds the reason that the network gives, now and then as a code alone.
    const { message, cause } = error as Error & { cause?: NodeJS.ErrnoException };
    const reason = cause?.message || cause?.code || message;
    throw new Error(`${address} doesn't answer: ${reason}`, { cause: error });
  }
}

/** The text of a file beside the pages. */
async function read(
  address: string,
  type: string,
  headers: Readonly<Record<string, string>> = FILE_HEADERS,
): Promise<string> {
  const answer = await ask(address);
  compare(answer, 200, { ...headers, "Content-Type": type });
  return answer.text();
}

type Incidents = ReturnType<typeof incidentData>;
async function incidentsAt(origin: string): Promise<Incidents> {
  const answer = await ask(`${origin}/api/incidents`);
  assert(answer.status !== 503, `${answer.url} answers 503, as it does before the first poll.`);
  compare(answer, 200, { ...FILE_HEADERS, "Content-Type": "application/json" });
  return (await answer.json()) as Incidents;
}

/** Compares the status and the headers of an answer with the expected ones. */
function compare(
  answer: Pick<Response, "url" | "status" | "headers">,
  status: number,
  headers: Readonly<Record<string, string>>,
): void {
  assert(answer.status === status, `${answer.url} answers ${String(answer.status)}.`);
  for (const [name, value] of Object.entries(headers)) {
    const found = answer.headers.get(name);
    assert(found === value, `${answer.url} has ${name}: ${found ?? "nothing"}`);
  }
}

/** The contact Worker sets these for its page itself. */
const OF_CONTACT = ["Content-Security-Policy-Report-Only", "Referrer-Policy"];

/** Opens a page in Chrome, and checks it and its picture for shared links. */
async function visit(address: string, browser: Browser): Promise<void> {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", ({ message }) => errors.push(message));
  page.on("console", (line) => {
    // Chrome logs a violation of a policy that only reports as plain information.
    const isViolation = line.text().includes("Content Security Policy");
    if (line.type() === "error" || isViolation) errors.push(line.text());
  });
  const answer = await page.goto(address);
  const headers = new Headers(await answer?.allHeaders());
  const { canonical, picture, footer } = await page.evaluate<Partial<Record<string, string>>>(`({
    canonical: document.querySelector("link[rel=canonical]")?.href,
    picture: document.querySelector("meta[property='og:image']")?.content,
    footer: document.querySelector("footer")?.textContent,
  })`);
  await page.close();

  const expected = Object.entries(HEADERS).filter(
    ([name]) => !address.endsWith("/contact") || !OF_CONTACT.includes(name),
  );
  const found = { url: address, status: answer?.status() ?? 0, headers };
  compare(found, 200, Object.fromEntries(expected));
  assert(canonical === address, `${address} names ${canonical ?? "nothing"} as its address.`);
  assert(footer?.includes(COPY.purpose), `${address} has no footer.`);
  assert(errors.length === 0, `${address} logs "${errors.join('", "')}"`);
  assert(picture !== undefined, `${address} names no picture.`);
  compare(await ask(picture), 200, { "Content-Type": "image/png" });
}
