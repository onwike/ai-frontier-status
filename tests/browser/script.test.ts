import type { Locator, Page, Route } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, test } from "vitest";
import { READER } from "../pages/sample.ts";
import { dataFor, overcome } from "../pages/scenarios.ts";
import { fileOf, type Part } from "../wording/lines.ts";
import { openSite, type Site } from "./visit.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite({ data: dataFor("cascade"), settings: { look: inject("look") } });
});
beforeEach(() => {
  site.content.now = READER.now;
  site.content.data = dataFor("cascade");
});
afterEach(() => site.leave());
afterAll(() => site.close());

/** Jumps ahead in time, for the site and for the page. */
async function pass(page: Page, seconds: number): Promise<void> {
  site.content.now = new Date((site.content.now ?? READER.now).getTime() + seconds * 1000);
  await page.clock.fastForward(seconds * 1000);
}
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const textOf = (page: Page, selector: string) => page.locator(selector).first().innerText();
const focused = (page: Page) =>
  page.evaluate(
    () =>
      document.activeElement?.getAttribute("aria-label") ??
      document.activeElement?.textContent.trim(),
  );
/** What a screen reader hears after an action. */
const heard = (page: Page) => expect.poll(() => page.locator("[data-status]").textContent());
/** A page that is still there keeps the mark, and one that has been loaded again has none. */
const mark = (page: Page) => page.evaluate(() => void Object.assign(window, { marked: true }));
const isMarked = (page: Page) => page.evaluate(() => "marked" in window);
/** Empties the status line, so that a test hears whether it speaks again. */
const hush = (page: Page) =>
  page.evaluate(() => document.querySelector("[data-status]")?.replaceChildren());

describe("an open page", () => {
  test("brings itself up to date every minute, and leaves the reader's place alone", async () => {
    site.content.data = dataFor("quiet");
    const { page, problems } = await site.visit();
    await page.locator("summary").click();
    await button(page, /^OpenAI/).press("Enter");
    await mark(page);

    site.content.data = dataFor("cascade", new Date(READER.now.getTime() + 61_000));
    await pass(page, 61);

    await page.locator(".wire.troubled").first().waitFor({ state: "attached" });
    expect(await textOf(page, "h1")).toBe(
      "Cloudflare and three providers that depend on it report degraded performance.",
    );
    expect(await focused(page)).toBe("OpenAI, degraded. Shows what it runs on.");
    expect(await button(page, /^OpenAI/).getAttribute("aria-pressed")).toBe("true");
    expect(await page.locator("[data-panel=openai]").isVisible()).toBe(true);
    expect(await page.locator("details").getAttribute("open")).toBe("");
    expect(await isMarked(page)).toBe(true);
    expect(problems).toEqual([]);
  });

  test("counts the seconds since the last poll", async () => {
    const { page } = await site.visit();
    expect(await textOf(page, "[data-polled]")).toMatch(/^Live · last poll 4\d s ago$/);
    await pass(page, 40);
    expect(await textOf(page, "[data-polled]")).toMatch(/^Live · last poll 8\d s ago$/);
  });

  test("gives its times in the reader's own zone", async () => {
    const { page } = await site.visit({ timezoneId: "Asia/Tokyo" });
    await expect
      .poll(() => page.locator(".kicker").textContent())
      .toBe("Friday, December 18 · 3:31 AM GMT+9");
  });

  test("says one time since when it has had no connection, and fades once its readings are too old", async () => {
    const { page } = await site.visit();
    const notice = page.locator("[data-lost]").first();
    const isStale = () => page.evaluate(() => document.documentElement.matches(".stale"));
    expect(await notice.isVisible()).toBe(false);

    await page.context().setOffline(true);
    await pass(page, 61);
    await notice.waitFor();
    const line = "No connection since 1:31 PM. The states are from that time.";
    expect(await notice.innerText()).toBe(line);
    await heard(page).toBe(line);
    expect(await textOf(page, "[data-polled]")).toMatch(/^Last poll 10\d s ago$/);
    expect(await isStale()).toBe(false);

    await hush(page);
    const retry = page.waitForEvent("requestfailed");
    await pass(page, 11);
    await retry;
    await pass(page, 1);
    expect(await page.locator("[data-status]").textContent()).toBe("");
    await pass(page, 14 * 60);
    expect(await isStale()).toBe(true);

    await page.context().setOffline(false);
    await notice.waitFor({ state: "hidden" });
    expect(await isStale()).toBe(false);
  });

  test.each([
    ["script", "/", /\w+\.js/, "text/javascript"],
    ["second stylesheet", "/engineering", /(?<=\.css[^]+)\w+\.css/, "text/css"],
  ])("loads again once the site has a new %s", async (_, path, file, contentType) => {
    const { page } = await site.visit({ path });
    await mark(page);
    await page.route(`**${path}`, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(file, "new-file");
      await route.fulfill({ response, body });
    });
    await page.route("**/new-file", (route) => route.fulfill({ body: "", contentType }));
    await pass(page, 61);
    await expect.poll(() => isMarked(page)).toBe(false);
  });

  test("keeps a form when the site has new files, with the age of the states around it", async () => {
    site.content.contact = () =>
      new Response('<input aria-label="One field" />', {
        headers: { "Content-Type": "text/html" },
      });
    const { page } = await site.visit({ path: "/contact" });
    delete site.content.contact;
    const [field, notice] = [page.getByLabel("One field"), page.locator("[data-lost]").first()];
    await field.fill("One message");
    await mark(page);
    await page.context().setOffline(true);
    await pass(page, 5 * 60);
    await notice.waitFor();

    site.content.data = dataFor("cascade", site.content.now);
    await page.route("**/contact", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/\w+\.js/, "new-file");
      await route.fulfill({ response, body });
    });
    await page.context().setOffline(false);
    await notice.waitFor({ state: "hidden" });
    expect(await textOf(page, "[data-polled]")).toMatch(/last poll [5-7] min ago$/);
    expect(await field.inputValue()).toBe("One message");
    expect(await isMarked(page)).toBe(true);
  });
});

describe("the history", () => {
  test("has one latest value at every width, with a script and without", async () => {
    const latest = async (width: number, javaScriptEnabled: boolean) => {
      const { page } = await site.visit({ viewport: { width, height: 900 }, javaScriptEnabled });
      const chart = page.getByRole("img", { name: /^Availability across/ });
      const name = (await chart.getAttribute("aria-label")) ?? "";
      return [await textOf(page, "[data-value]"), name.replace(/.*, latest /, "")];
    };
    for (const width of [1280, 390]) {
      for (const javaScriptEnabled of [true, false]) {
        expect(await latest(width, javaScriptEnabled)).toEqual(["62.50%", "62.50%."]);
      }
    }
  });

  test("changes its range in place", async () => {
    const { page } = await site.visit();
    await mark(page);
    const week = page.getByRole("link", { name: "7 days" });
    await week.click();
    await page.locator("a[aria-current=true]", { hasText: "7 days" }).waitFor();
    expect(
      await page.getByRole("img", { name: /^Availability across/ }).getAttribute("aria-label"),
    ).toMatch(/last 7 days/);
    expect(new URL(page.url()).search).toBe("?range=7d");
    expect(await focused(page)).toBe("7 days");
    expect(await isMarked(page)).toBe(true);
  });

  test("dims its drawing until the range that the reader chose last is there, or can't come", async () => {
    const { page } = await site.visit({ reducedMotion: "reduce" });
    const opacity = () => page.locator(".plots").evaluate((one) => getComputedStyle(one).opacity);
    const waiting: Route[] = [];
    await page.route(/range=/, (route) => void waiting.push(route));
    const choose = async (range: string) => {
      const before = waiting.length;
      await page.getByRole("link", { name: range }).click();
      await expect.poll(() => waiting.length).toBe(before + 1);
    };
    expect(await opacity()).toBe("1");
    await choose("7 days");
    await choose("30 days");
    expect(await opacity()).toBe("0.5");

    const first = page.waitForResponse(/range=7d/);
    await waiting[0]?.continue();
    await (await first).finished();
    // The page has read the first answer once it has another one after it.
    await page.evaluate(() => fetch("/robots.txt").then((answer) => answer.text()));
    expect(await opacity()).toBe("0.5");
    await waiting[1]?.continue();
    await page.locator("a[aria-current=true]", { hasText: "30 days" }).waitFor();
    expect(await opacity()).toBe("1");

    await choose("24 hours");
    expect(await opacity()).toBe("0.5");
    await waiting[2]?.abort();
    await page.locator(".history [data-lost]").waitFor();
    expect(await opacity()).toBe("1");
  });

  test("starts each range at its latest bar, whatever bar the reader has chosen in another", async () => {
    const { page } = await site.visit({ path: "/?range=7d" });
    await button(page, "Earlier point").click();
    expect(await textOf(page, "[data-time]")).toBe("Dec 17, 2026, 1:00 PM");
    for (const range of ["24 hours", "7 days"]) {
      await page.getByRole("link", { name: range }).click();
      await page.locator("a[aria-current=true]", { hasText: range }).waitFor();
      expect(await textOf(page, "[data-time]")).toBe("Dec 17, 2026, 1:31 PM");
    }
  });

  test("says beside its ranges that the connection is gone, and shows the range once it's back", async () => {
    const { page } = await site.visit();
    const notice = page.locator(".history [data-lost]");
    const isInView = () =>
      notice.evaluate((line) => {
        const { top, bottom, height } = line.getBoundingClientRect();
        return height > 0 && top > 0 && bottom < innerHeight;
      });
    const line = "No connection since 1:31 PM. The states are from that time.";

    await page.context().setOffline(true);
    await page.getByRole("link", { name: "7 days" }).click();
    await expect.poll(isInView).toBe(true);
    expect(await notice.innerText()).toBe(line);
    await heard(page).toBe(line);
    await hush(page);
    await page.getByRole("link", { name: "30 days" }).click();
    await heard(page).toBe(line);

    await page.context().setOffline(false);
    await page.locator("a[aria-current=true]", { hasText: "30 days" }).waitFor();
    expect(await notice.isVisible()).toBe(false);
  });

  test("reads one bar at a time with the buttons and their keys", async () => {
    const { page } = await site.visit();
    const reading = async () => [
      await textOf(page, "[data-value]"),
      await textOf(page, "[data-time]"),
    ];
    expect(await reading()).toEqual(["62.50%", "Dec 17, 2026, 1:31 PM"]);
    const earlier = button(page, "Earlier point");
    await earlier.click();
    expect(await reading()).toEqual(["66.66%", "Dec 17, 2026, 1:30 PM"]);
    await heard(page).toBe("Dec 17, 2026, 1:30 PM: 66.66% availability");
    await earlier.press("Home");
    expect(await reading()).toEqual(["100.00%", "Dec 16, 2026, 2:00 PM"]);
    await earlier.press("End");
    expect(await reading()).toEqual(["62.50%", "Dec 17, 2026, 1:31 PM"]);
  });

  test.each([
    ["/", ".plot.full", "Dec 17, 2026, 2:00 AM"],
    ["/openai", ".probe-plot", "1:45 AM to 2:00 AM"],
  ])(
    "on %s reads the bar under the pointer, and stays at it as time goes on",
    async (path, selector, bar) => {
      const { page } = await site.visit({ path });
      const plot = page.locator(selector).locator("svg");
      const { width = 0, height = 0 } = (await plot.boundingBox()) ?? {};
      await plot.hover({ position: { x: width / 2, y: height / 2 } });
      expect(await textOf(page, "[data-time]")).toBe(bar);
      await pass(page, 15 * 60);
      await page.locator(selector).getByText("1:46 PM").waitFor();
      expect(await textOf(page, "[data-time]")).toBe(bar);
    },
  );

  test("stays at the latest bar until the reader chooses another", async () => {
    const { page } = await site.visit();
    for (const [seconds, time] of [
      [14 * 60, "1:45 PM"],
      [61, "1:46 PM"],
    ] as const) {
      await pass(page, seconds);
      await expect.poll(() => textOf(page, "[data-time]")).toBe(`Dec 17, 2026, ${time}`);
    }
  });

  test("goes back and forth through the hour that comes twice when the clocks go back", async () => {
    const now = new Date("2026-11-01T07:01:20Z");
    site.content.now = now;
    site.content.data = dataFor("quiet", now);
    const { page } = await site.visit();
    const time = () => textOf(page, "[data-time]");
    await expect.poll(time).toBe("Nov 1, 2026, 2:01 AM");
    const walk = async (name: string) => {
      const times: string[] = [];
      for (let steps = 0; steps < 10; steps += 1) {
        await button(page, name).click();
        times.push((await time()).replace("Nov 1, 2026, ", ""));
      }
      return times;
    };
    const quarters = ["1:45 AM", "1:30 AM", "1:15 AM", "1:00 AM"];
    const back = ["2:00 AM", ...quarters, ...quarters, "12:45 AM"];
    expect(await walk("Earlier point")).toEqual(back);
    expect(await walk("Later point")).toEqual([...back.slice(0, -1).toReversed(), "2:01 AM"]);
  });

  test.each([
    ["/", ".plot.narrow svg", "Dec 16, 2026, 9:00 PM", "Dec 17, 2026, 4:30 AM"],
    ["/openai", ".probe-plot svg", "8:45 PM to 9:00 PM", "4:00 AM to 4:15 AM"],
  ])(
    "on %s follows a finger that taps or goes sideways, while the page still scrolls and zooms",
    async (path, selector, early, late) => {
      const { page } = await site.visit({
        path,
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      });
      const plot = page.locator(selector);
      await plot.scrollIntoViewIfNeeded();
      const session = await page.context().newCDPSession(page);
      /** Leads a finger from point to point: a share of the chart's width, and pixels from its top. */
      const lead = async (...points: [across: number, down: number][]) => {
        const { x = 0, y = 0, width = 0 } = (await plot.boundingBox()) ?? {};
        for (const [index, [across, down]] of points.entries()) {
          await session.send("Input.dispatchTouchEvent", {
            type: index === 0 ? "touchStart" : "touchMove",
            touchPoints: [{ x: x + across * width, y: y + down }],
          });
        }
      };
      const lift = () =>
        session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      const time = () => textOf(page, "[data-time]");
      const scrolled = () => page.evaluate(() => scrollY);

      await lead([0.3, 75]);
      await lift();
      await expect.poll(time).toBe(early);
      await lead([0.3, 75], [0.4, 75], [0.5, 75], [0.6, 75]);
      await expect.poll(time).toBe(late);
      await lift();
      await lead([0.6, 75], [0.5, 75], [0.4, 75], [0.3, 75]);
      await expect.poll(time).toBe(early);
      await lift();

      for (const down of [40, -40]) {
        const before = await scrolled();
        await lead([0.8, 75], [0.81, 75 + down], [0.82, 75 + 2 * down], [0.83, 75 + 3 * down]);
        await lift();
        await expect.poll(scrolled).not.toBe(before);
        expect(await time()).toBe(early);
      }
      expect(await plot.evaluate((chart) => getComputedStyle(chart).touchAction)).toBe(
        "pan-y pinch-zoom",
      );
    },
  );
});

describe("the board", () => {
  const rows = (page: Page) => page.locator(".row:visible .name").allInnerTexts();

  test("filters its providers", async () => {
    const { page } = await site.visit();
    await button(page, "Issues only").click();
    expect(await rows(page)).toEqual(["OpenAI", "SpaceXSI", "Perplexity"]);
    await heard(page).toBe("Three providers report issues.");
    await pass(page, 61);
    expect(await rows(page)).toEqual(["OpenAI", "SpaceXSI", "Perplexity"]);
    await button(page, "All 8").click();
    expect(await rows(page)).toHaveLength(8);
  });

  test("says when the filter leaves no provider", async () => {
    site.content.data = dataFor("quiet");
    const { page } = await site.visit();
    await button(page, "Issues only").click();
    expect(await rows(page)).toEqual([]);
    expect(await page.locator(".no-issues").innerText()).toBe("No provider reports an issue.");
    await heard(page).toBe("No provider reports an issue.");
  });

  test("shows what a platform carries, and goes back to where it was chosen", async () => {
    const { page } = await site.visit();
    const dim = () =>
      page.locator("li.dim").evaluateAll((all) => all.map((one) => one.getAttribute("data-node")));
    await button(page, /^Cloudflare/).click();
    const line = "OpenAI, Anthropic, SpaceXSI and Perplexity run on it.";
    expect(await page.locator("[data-panel=cloudflare] p").innerText()).toContain(line);
    await expect.poll(() => page.locator("[data-status]").textContent()).toContain(line);
    expect(await dim()).toContain("deepseek");
    expect(await dim()).not.toContain("openai");
    await button(page, "Clear").click();
    expect(await dim()).toEqual([]);
    expect(await focused(page)).toMatch(/^Cloudflare/);
  });
});

describe("the last cascade", () => {
  beforeEach(() => {
    site.content.data = dataFor("replay");
  });
  const key = (page: Page) => page.getByRole("link", { name: "Replay the last cascade" });
  const block = (page: Page) => page.getByRole("region", { name: "How the degradation spread" });
  const isInView = (page: Page) =>
    block(page).evaluate((part) => {
      const { top, bottom } = part.getBoundingClientRect();
      const bar = document.querySelector(".bar")?.getBoundingClientRect().bottom ?? 0;
      return top >= bar && bottom <= innerHeight;
    });
  /** Holds the replay at a time, and tells who shows by then: by a dot and a name, and in the list. */
  const namesAt = (page: Page, ms: number) =>
    block(page).evaluate((part, time) => {
      for (const step of part.getAnimations({ subtree: true })) {
        step.pause();
        step.currentTime = time;
      }
      const kinds = ["circle", "text", "li"].map((kind) => [...part.querySelectorAll(kind)]);
      return [...part.querySelectorAll(".spread-name")].flatMap(({ textContent }, index) => {
        const shown = new Set(kinds.map((all) => getComputedStyle(all[index] ?? part).opacity));
        if (shown.size > 1) return [`${textContent} in part`];
        return shown.has("1") ? [textContent] : [];
      });
    }, ms);
  const steps = (page: Page) =>
    block(page).evaluate((part) => part.getAnimations({ subtree: true }).length);
  const ALL = ["Cloudflare", "OpenAI and Perplexity", "SpaceXSI"];
  const TOLD =
    "Dec 14, 1:10 PM to 1:30 PM. 1:10 PM Cloudflare. 1:15 PM OpenAI and Perplexity. 1:20 PM SpaceXSI. All three went degraded within 10 minutes of Cloudflare.";

  test("is where the key leads without a script", async () => {
    const { page } = await site.visit({ javaScriptEnabled: false });
    await key(page).click();
    expect(await isInView(page)).toBe(true);
  });

  test("plays its names in about five seconds, the platform first, and is whole again at the end", async () => {
    const { page, problems } = await site.visit();
    const line = page.locator(".spread-reach");
    const reach = () => line.evaluate((one) => parseFloat(getComputedStyle(one).strokeDasharray));
    await key(page).click();
    expect(await isInView(page)).toBe(true);
    expect(await namesAt(page, 0)).toEqual([]);
    expect(await namesAt(page, 400)).toEqual(ALL.slice(0, 1));
    expect(await namesAt(page, 2_300)).toEqual(ALL.slice(0, 1));
    expect(await reach()).toBeCloseTo(0.5);
    expect(await namesAt(page, 2_700)).toEqual(ALL.slice(0, 2));
    expect(await namesAt(page, 4_600)).toEqual(ALL.slice(0, 2));
    expect(await namesAt(page, 5_000)).toEqual(ALL);
    expect(await reach()).toBeNaN();
    expect(problems).toEqual([]);
  });

  test("plays the platform first when a provider was in trouble in the same minute", async () => {
    site.content.data = { ...dataFor("quiet"), cascade: overcome(READER.now, { openai: 0 }) };
    const { page } = await site.visit();
    await key(page).click();
    expect(await namesAt(page, 4_600)).toEqual(["Cloudflare"]);
    expect(await namesAt(page, 5_000)).toEqual(["Cloudflare", "OpenAI"]);
  });

  test("plays again with every press, by mouse or keyboard, and tells it once each time", async () => {
    const { page } = await site.visit();
    expect(await steps(page)).toBe(0);
    await key(page).click();
    await heard(page).toBe(TOLD);
    const count = await steps(page);
    await namesAt(page, 2_700);
    await hush(page);
    await key(page).press("Enter");
    await heard(page).toBe(TOLD);
    expect(await focused(page)).toBe("Replay the last cascade");
    expect(await steps(page)).toBe(count);
    expect(await namesAt(page, 400)).toEqual(ALL.slice(0, 1));

    await hush(page);
    await block(page).evaluate((part) => {
      for (const step of part.getAnimations({ subtree: true })) step.finish();
    });
    await pass(page, 1);
    expect(await page.locator("[data-status]").textContent()).toBe("");
    expect(await namesAt(page, 0)).toEqual(ALL);
  });

  test("stands still for a reader who wants less motion, and once the motion is paused", async () => {
    const { page } = await site.visit({ reducedMotion: "reduce" });
    await key(page).click();
    expect(await isInView(page)).toBe(true);
    await heard(page).toBe(TOLD);
    expect(await steps(page)).toBe(0);

    const { page: other } = await site.visit();
    await key(other).click();
    expect(await steps(other)).toBeGreaterThan(0);
    await button(other, "Pause motion").click();
    expect(await steps(other)).toBe(0);
    expect(await namesAt(other, 0)).toEqual(ALL);
  });

  test("goes on playing while the page brings itself up to date, until there is trouble", async () => {
    const { page } = await site.visit();
    await key(page).click();
    expect(await namesAt(page, 400)).toEqual(ALL.slice(0, 1));
    const later = (seconds: number) => new Date(READER.now.getTime() + seconds * 1000);
    site.content.data = dataFor("replay", later(61));
    await pass(page, 61);
    await page.getByText("1:32 PM EST").waitFor();
    expect(await namesAt(page, 2_700)).toEqual(ALL.slice(0, 2));

    site.content.data = dataFor("cascade", later(122));
    await pass(page, 61);
    await key(page).waitFor({ state: "detached" });
    expect(await textOf(page, "#spread .meta")).toBe("1:10 PM to 1:30 PM");
    expect(await steps(page)).toBe(0);
    expect(await namesAt(page, 0)).toEqual(ALL);
  });
});

describe("the search", () => {
  const found = (page: Page) => page.locator("[data-name]:visible .hit-name").allInnerTexts();

  test("finds a provider with the keyboard alone, and gives the focus back", async () => {
    const { page } = await site.visit();
    const open = button(page, "Search providers and pages");
    await open.press("Enter");
    expect(await focused(page)).toBe("Search providers and pages");
    await page.keyboard.type("cohere");
    expect(await found(page)).toEqual([
      "Cohere",
      "Cohere / Command",
      "Cohere / Embed",
      "Cohere / Rerank",
    ]);
    await expect.poll(() => page.locator("[data-found]").textContent()).toBe("Four results.");
    await page.keyboard.press("ArrowDown");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("href"))).toBe("/cohere");
    await page.keyboard.press("Escape");
    expect(await page.getByRole("dialog").isVisible()).toBe(false);
    expect(await page.evaluate(() => document.activeElement?.hasAttribute("data-search"))).toBe(
      true,
    );
  });

  test("finds a page by the words of its name", async () => {
    const { page } = await site.visit();
    await button(page, "Search providers and pages").click();
    for (const [typed, name] of [
      ["openai api", "OpenAI / API"],
      ["cloudf", "Cloudflare"],
      [" live ", "Live board"],
    ] as const) {
      await page.locator("[data-query]").fill(typed);
      expect(await found(page)).toEqual([name]);
    }
    await expect.poll(() => page.locator("[data-found]").textContent()).toBe("One result.");
  });

  test("says when it finds nothing", async () => {
    const { page } = await site.visit();
    await button(page, "Search providers and pages").click();
    await page.keyboard.type("nobody");
    expect(await page.locator("[data-none]").innerText()).toBe(
      "No matches. Search by provider or page name.",
    );
    await button(page, "Close").click();
    expect(await page.getByRole("dialog").isVisible()).toBe(false);
  });
});

describe("a panel that closes gives the focus back", () => {
  const hasFocus = (key: Locator) => key.evaluate((one) => one === document.activeElement);
  /** Some browsers leave the focus where it is when a reader clicks a key. */
  const keepFocus = (page: Page) =>
    page.evaluate(() => {
      addEventListener("mousedown", (event) => {
        event.preventDefault();
      });
    });

  test.each([
    ["/", "Search providers and pages", "Close"],
    ["/nowhere", "Search providers and pages", "Close"],
    ["/", /^Cloudflare/, "Clear"],
  ])("on %s to %s, by mouse and by keyboard", async (path, opener, closer) => {
    const { page } = await site.visit({ path });
    await keepFocus(page);
    const key = button(page, opener);
    for (const press of [(one: Locator) => one.click(), (one: Locator) => one.press("Enter")]) {
      await press(key);
      await press(button(page, closer));
      expect(await hasFocus(key)).toBe(true);
    }
  });

  test("when the reader clicks beside the search", async () => {
    const { page } = await site.visit();
    await keepFocus(page);
    const key = button(page, "Search providers and pages");
    await key.click();
    await page.mouse.click(4, 4);
    expect(await page.getByRole("dialog").isVisible()).toBe(false);
    expect(await hasFocus(key)).toBe(true);
  });
});

test("the theme that a reader chooses is there again before the next page shows", async () => {
  const { page } = await site.visit({ colorScheme: "light" });
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  expect(await scheme()).toBe("light dark");
  await button(page, "Night theme").click();
  expect(await scheme()).toBe("dark");
  await page.route("**/", async (route) => {
    const response = await route.fetch();
    // The rest of the page never comes, and the theme is there all the same.
    const body = (await response.text()).split("<body>")[0] ?? "";
    await route.fulfill({ response, body });
  });
  await page.reload();
  expect(await scheme()).toBe("dark");
});

describe("the choices of a reader", () => {
  const choices = (page: Page) =>
    page.evaluate(() => ({
      scheme: getComputedStyle(document.documentElement).colorScheme,
      pressed: [...document.querySelectorAll(".bar [aria-pressed=true]")].map(
        ({ ariaLabel }) => ariaLabel,
      ),
    }));
  const made = { scheme: "dark", pressed: ["Pause motion", "Night theme"] };

  test("hold on the page that they go back to, where the search is closed again", async () => {
    const { page } = await site.visit({ colorScheme: "light" });
    await mark(page);
    await button(page, "Search providers and pages").click();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/openai");
    await button(page, "Night theme").click();
    await button(page, "Pause motion").click();
    expect(await choices(page)).toEqual(made);

    await page.goBack({ waitUntil: "commit" });
    await expect.poll(() => choices(page)).toEqual(made);
    expect(await page.getByRole("dialog").isVisible()).toBe(false);
    expect(await isMarked(page)).toBe(true);
  });

  test("hold on the open page when the browser keeps nothing", async () => {
    const { page } = await site.visit({ colorScheme: "light" });
    await page.addInitScript(() => {
      const refuse = () => {
        throw new DOMException("Access is denied for this document.", "SecurityError");
      };
      Object.defineProperty(window, "localStorage", { get: refuse });
    });
    await page.reload();
    await button(page, "Night theme").click();
    await button(page, "Pause motion").click();
    expect(await choices(page)).toEqual(made);
  });

  test("hold in every open tab", async () => {
    const { page } = await site.visit({ colorScheme: "light" });
    const other = await page.context().newPage();
    await other.goto("/about");
    await button(other, "Night theme").click();
    await button(other, "Pause motion").click();
    await expect.poll(() => choices(page)).toEqual(made);
  });
});

test("a phone shows the menu on request, and closes it for a reader who comes back", async () => {
  const { page } = await site.visit({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const menu = button(page, "Menu");
  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link").first();
  expect([await menu.getAttribute("aria-expanded"), await link.isVisible()]).toEqual([
    "false",
    false,
  ]);
  await menu.tap();
  expect([await menu.getAttribute("aria-expanded"), await link.isVisible()]).toEqual([
    "true",
    true,
  ]);
  await mark(page);
  await page.getByRole("link", { name: "Providers" }).first().tap();
  await page.waitForURL("**/providers");
  await page.goBack({ waitUntil: "commit" });
  await expect.poll(() => link.isVisible()).toBe(false);
  expect(await isMarked(page)).toBe(true);
});

test("without a script the page has every state, and no control that would do nothing", async () => {
  const { page } = await site.visit({ javaScriptEnabled: false });
  expect(await page.locator(".row .state").allInnerTexts()).toHaveLength(8);
  for (const name of [
    "Issues only",
    "Search providers and pages",
    "Pause motion",
    "Earlier point",
  ]) {
    expect(await button(page, name).count()).toBe(0);
  }
  await page.getByRole("link", { name: "30 days" }).click();
  expect(await page.locator("a[aria-current=true]").innerText()).toBe("30 days");
});

test("the script says what tests/wording/script.txt says", async () => {
  const { page } = await site.visit();
  /** A line that the script empties before it speaks. */
  const said = async (line: string, from = page) => {
    await expect.poll(() => textOf(from, line)).not.toBe("");
    return textOf(from, line);
  };
  const found: string[] = [];
  await button(page, "Search providers and pages").click();
  for (const words of ["nobody", "muse", "cohere", " "]) {
    await page.locator("[data-query]").fill(words);
    found.push(await said("[data-found]"));
  }
  await button(page, "Close").click();

  await button(page, "Earlier point").click();
  const bar = await said("[data-status]");
  const { page: detail } = await site.visit({ path: "/openai" });
  await button(detail, "Earlier check").click();
  const check = await said("[data-status]", detail);

  site.content.data = dataFor("replay");
  const { page: calm } = await site.visit();
  await calm.getByRole("link", { name: "Replay the last cascade" }).click();
  const cascade = await said("[data-status]", calm);

  const notice = () => textOf(page, "[data-lost]");
  await page.context().setOffline(true);
  await pass(page, 111);
  await page.locator("[data-lost]").first().waitFor();
  const lost = [await notice(), await textOf(page, "[data-polled]")];
  await pass(page, 24 * 60 * 60);
  await expect.poll(notice).not.toBe(lost[0]);

  const parts: Part[] = [
    ["A search for “nobody”, “muse”, “cohere” and nothing", found],
    ["A step to an earlier bar of the history, and to an earlier probe check", [bar, check]],
    ["A press on “Replay the last cascade”", [cascade]],
    ["A page that has lost its connection", lost],
    ["A page that lost its connection a day ago", [await notice()]],
  ];
  await expect(fileOf(parts)).toMatchFileSnapshot("../wording/script.txt");
});
