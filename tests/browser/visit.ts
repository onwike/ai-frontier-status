import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";
import { buildSite } from "../../tools/build-site.ts";
import { READER } from "../pages/sample.ts";
import { serveSite, type Content, type Server } from "./server.ts";

declare module "vitest" {
  interface ProvidedContext {
    /** The look that a run of these tests is about. */
    look: string;
  }
}

/** A page in Chrome, with everything that went wrong on it. */
export interface Visit {
  page: Page;
  problems: string[];
}

/** Pages that a test can open. */
export interface Pages {
  /** Where the built pages are. */
  folder: string;
  url: string;
  browser: Browser;
  visit: (options?: BrowserContextOptions & { path?: string }) => Promise<Visit>;
  /** Closes the open pages, so that they take no time from the next ones. */
  leave: () => Promise<void>;
  close: () => Promise<void>;
}

export interface Site extends Pages {
  content: Content;
}

/** Builds the site, serves it and opens it in Chrome. */
export const openSite = async (content: Content): Promise<Site> => ({
  content,
  ...(await openPages(buildSite, (folder) => serveSite(folder, content))),
});

/** Builds pages, serves them and opens them in Chrome. The clock stands at the time of the samples. */
export async function openPages(
  build: (folder: string) => Promise<void>,
  serve: (folder: string) => Promise<Server>,
): Promise<Pages> {
  const folder = await mkdtemp(join(tmpdir(), "site-"));
  await build(folder);
  const server = await serve(folder);
  const browser = await chromium.launch({
    channel: "chrome",
    // Chrome keeps a page that the reader leaves, and so does this one.
    ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  return {
    folder,
    url: server.url,
    browser,
    async visit({ path = "/", ...options } = {}) {
      const context = await browser.newContext({
        baseURL: server.url,
        timezoneId: READER.zone,
        viewport: { width: 1280, height: 900 },
        ...options,
      });
      context.setDefaultTimeout(5000);
      const page = await context.newPage();
      const problems: string[] = [];
      page.on("pageerror", ({ message }) => problems.push(message));
      page.on("console", (message) => {
        if (["error", "warning"].includes(message.type())) problems.push(message.text());
      });
      if (options.javaScriptEnabled !== false)
        await page.clock.install({ time: READER.now.getTime() });
      await page.goto(path);
      await page.evaluate("document.fonts.ready.then(() => true)");
      return { page, problems };
    },
    async leave() {
      const contexts = browser.contexts();
      // A page may still wait for an answer that its test changes on the way.
      const pages = contexts.flatMap((context) => context.pages());
      await Promise.all(pages.map((page) => page.unrouteAll({ behavior: "ignoreErrors" })));
      await Promise.all(contexts.map((context) => context.close()));
    },
    async close() {
      await browser.close();
      server.close();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
