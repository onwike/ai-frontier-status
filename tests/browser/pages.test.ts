import type { Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, test } from "vitest";
import type { PageData } from "../../src/pages/data.ts";
import { at, READER } from "../pages/sample.ts";
import { dataFor } from "../pages/scenarios.ts";
import { layoutFaults } from "./layout.ts";
import { scan, spacingFaults } from "./scan.ts";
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

test.each([
  ["/providers", "cascade"],
  ["/openai", "cascade"],
  ["/openai", "empty"],
  ["/cohere", "outage"],
  ["/deepseek", "stale"],
  ["/openai/api", "limited"],
  ["/anthropic", "past"],
  ["/meta/muse", "quiet"],
  ["/platforms/cloudflare", "cascade"],
  ["/data", "quiet"],
  ["/about", "quiet"],
  ["/contact", "quiet"],
  ["/privacy", "quiet"],
  ["/nowhere", "quiet"],
])("a scan finds no fault on %s, %s, at any width in either theme", async (path, scenario) => {
  site.content.data = dataFor(scenario);
  const { page, problems } = await site.visit({ path, reducedMotion: "reduce" });
  // Chrome itself reports the answer to an address without a page.
  const others = problems.filter((problem) => path !== "/nowhere" || !problem.includes("404"));
  expect([...(await scan(page)), ...others]).toEqual([]);
});

test.each([
  "/providers",
  "/openai",
  "/anthropic",
  "/platforms/cloudflare",
  "/data",
  "/about",
  "/contact",
  "/privacy",
])("%s still fits when a reader spaces the text out", async (path) => {
  const { page } = await site.visit({ path, reducedMotion: "reduce" });
  expect(await spacingFaults(page)).toEqual([]);
});

/** Pages, parts of them, and what the design gives these parts. */
const DESIGN: Record<string, [path: string, part: string, property: string, value: string][]> = {
  chart: [
    ["/", ".platforms-columns .column", "text-transform", "none"],
    ["/openai", "[role=tab]", "justify-content", "center"],
    ["/openai", ".product-lists", "display", "contents"],
    ["/openai", ".incidents", "overflow-x", "clip"],
    ["/deepseek", ".dependencies .sheet-head", "border-bottom-width", "0px"],
    ["/data", ".passage-in", "font-size", "16px"],
    ["/about", "h1", "font-size", "50px"],
    ["/about", ".passage-in", "line-height", "28.05px"],
  ],
  orbit: [
    ["/", ".plot svg", "background-position-y", "33.33%, 66.67%, 100%"],
    ["/providers", ".card-head", "row-gap", "10px"],
    ["/providers", ".provider-products .meta", "flex-basis", "100%"],
    ["/openai", ".product-lists", "border-top-width", "1px"],
    ["/openai", ".status", "font-size", "22px"],
    ["/openai", ".status .marked", "display", "flex"],
    ["/openai", ".official h2 span", "color", "rgb(10, 14, 22)"],
    ["/openai", ".halves", "align-items", "normal"],
    ["/openai", ".probe-plot svg", "background-position-y", "50%"],
    ["/openai", ".probe-plot .area", "opacity", "0.1"],
    ["/about", "h1 span", "color", "rgb(47, 68, 192)"],
    ["/about", ".page-keys .key", "min-height", "44px"],
  ],
};

test.each(DESIGN[inject("look")] ?? [])("on %s, %s has the %s %s", async (path, ...design) => {
  const [part, property, value] = design;
  const { page } = await site.visit({ path });
  const shown = page.locator(part).first();
  expect(
    await shown.evaluate((one, name) => getComputedStyle(one).getPropertyValue(name), property),
  ).toBe(value);
});

test.each(["/robots.txt", "/sitemap.xml", "/badge.svg", "/api/incidents"])(
  "Chrome shows %s without a fault",
  async (path) => {
    const { problems } = await site.visit({ path });
    expect(problems).toEqual([]);
  },
);

describe("the page of a provider", () => {
  test("keeps the dates of the last 30 days apart on a phone", async () => {
    const { page } = await site.visit({ path: "/openai", viewport: { width: 320, height: 800 } });
    const dates = page.locator(":is(.tape-dates, .month-dates) text");
    const touching = () =>
      dates.evaluateAll((texts) => {
        const places = texts.map((text) => text.getBoundingClientRect());
        return places.flatMap((one, index) =>
          places
            .slice(index + 1)
            .filter(
              (other) =>
                one.left < other.right &&
                other.left < one.right &&
                one.top < other.bottom &&
                other.top < one.bottom,
            ),
        ).length;
      });
    for (let calm = 0; calm < 8; calm += 1) {
      // Every day has an incident from then on, so the dates stand as close as they ever get.
      const incidents = Array.from({ length: 30 - calm }, (_, day) => ({
        reference: "openai/chatgpt",
        worst: "Degraded" as const,
        openedAt: new Date(at(9).getTime() - day * 86_400_000).toISOString(),
        closedAt: new Date(at(10).getTime() - day * 86_400_000).toISOString(),
      }));
      site.content.data = { ...dataFor("quiet"), incidents };
      await page.reload();
      expect(await dates.count()).toBeGreaterThan(2);
      expect(await touching(), `after ${String(calm)} calm days`).toBe(0);
    }
  });

  test("goes round the probe results with the arrow keys, and keeps the open one", async () => {
    const { page } = await site.visit({ path: "/openai" });
    const tab = (name: string) => page.getByRole("tab", { name });
    const panel = page.getByRole("tabpanel");
    expect(await panel.innerText()).toContain(
      "Reachability: the public endpoint answers normally.",
    );
    await tab("Reachability").focus();
    await page.keyboard.press("ArrowLeft");
    expect(await tab("Down").getAttribute("aria-selected")).toBe("true");
    expect(await tab("Down").evaluate((one) => one === document.activeElement)).toBe(true);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    const authenticated = "Authenticated: the provider serves this endpoint to signed-in users.";
    expect(await panel.innerText()).toContain(authenticated);
    await page.keyboard.press("End");
    expect(await tab("Down").getAttribute("tabindex")).toBe("0");
    await tab("Restricted").click();
    site.content.now = new Date(READER.now.getTime() + 61_000);
    await page.clock.runFor(61_000);
    await expect.poll(() => page.locator("[data-ago]").textContent()).toMatch(/^1\d\d s ago$/);
    expect(await tab("Restricted").getAttribute("aria-selected")).toBe("true");
    expect(await panel.count()).toBe(1);
  });

  test("reads the checks one by one", async () => {
    const { page } = await site.visit({ path: "/openai" });
    const reading = page.locator("figcaption p");
    expect(await reading.innerText()).toBe("1:30 PM to 1:31 PM: 215 ms");
    await page.getByRole("button", { name: "Earlier check" }).click();
    const before = await reading.innerText();
    expect(before).toMatch(/^1:15 PM to 1:30 PM: \d+ ms$/);
    await expect.poll(() => page.locator("[data-status]").textContent()).toBe(before);
  });

  test("opens the latest incident, and then leaves each one as the reader has it", async () => {
    const data = dataFor("past");
    site.content.data = data;
    const { page } = await site.visit({ path: "/anthropic" });
    const title = page.getByText("Elevated errors on the Claude API");
    const update = page.getByText("Cause found and a fix is rolling out.");
    const refresh = async (minute: number, incidents: PageData["incidents"]) => {
      site.content.now = new Date(READER.now.getTime() + minute * 61_000);
      const polledAt = site.content.now.toISOString();
      site.content.data = { ...data, polledAt, incidents };
      await page.clock.runFor(61_000);
      const shown = page.locator("[data-ago]");
      await expect.poll(() => shown.getAttribute("data-ago")).toBe(polledAt);
    };
    expect(await update.isVisible()).toBe(true);
    await title.click();
    await refresh(1, data.incidents);
    expect(await update.isVisible()).toBe(false);
    await title.click();
    const openedAt = new Date(READER.now.getTime() - 60_000).toISOString();
    const newest = { reference: "anthropic/claude-ai", openedAt, closedAt: null } as const;
    await refresh(2, [{ ...newest, worst: "Down" }, ...data.incidents]);
    expect(await page.locator(".incident").first().textContent()).toContain("Outage");
    expect(await update.isVisible()).toBe(true);
  });

  test("gives the incidents behind the last line the same look as the ones above it", async () => {
    const data = dataFor("past");
    const recent = [13, 14].map((day) => ({
      reference: "anthropic/claude-ai",
      openedAt: `2026-12-${String(day)}T12:00:00.000Z`,
      closedAt: `2026-12-${String(day)}T13:00:00.000Z`,
      worst: "Degraded" as const,
    }));
    site.content.data = { ...data, incidents: [...recent, ...data.incidents] };
    const { page } = await site.visit({ path: "/anthropic" });
    await page.getByText("3 more").click();
    const styles = await page.locator(".incident summary").evaluateAll((heads) =>
      heads.map((head) => {
        const title = head.querySelector(".incident-title") ?? head;
        const { minHeight, padding, borderTopWidth } = getComputedStyle(head);
        const { content } = getComputedStyle(title, "::before");
        return [minHeight, padding, borderTopWidth, getComputedStyle(title).color, content].join();
      }),
    );
    expect(styles.length).toBeGreaterThan(3);
    expect(new Set(styles).size).toBe(1);
  });

  test("keeps a long address in the title of an incident on a phone", async () => {
    const address = "https://api.example.com/v1/organizations/usage/completions?bucket_width=1h";
    const title = `Errors at ${address}`;
    const steps = [{ at: at(9).toISOString(), text: "Investigating." }];
    const one = { reference: "openai/chatgpt", openedAt: at(9).toISOString(), closedAt: null };
    site.content.data = {
      ...dataFor("quiet"),
      incidents: [{ ...one, worst: "Degraded", told: { title, notices: ["first", "second"] } }],
      notices: { first: { title, steps }, second: { title, steps } },
    };
    const phone = { viewport: { width: 320, height: 800 }, reducedMotion: "reduce" } as const;
    const { page } = await site.visit({ path: "/openai", ...phone });
    expect(await page.locator(".incident").getByText(address).count()).toBe(3);
    expect(await layoutFaults(page)).toEqual([]);
  });

  test("shows everything without the script", async () => {
    const { page } = await site.visit({ path: "/openai", javaScriptEnabled: false });
    const words = await page.locator("main").innerText();
    for (const line of ["Reachability: ", "Authenticated: ", "Restricted: ", "Down: "]) {
      expect(words).toContain(line);
    }
    expect(await page.getByRole("tab").count()).toBe(0);
  });
});

test("the code beside the wires has the colour of the page's state", async () => {
  const { page } = await site.visit({ path: "/openai" });
  const code = page.locator(".needs :is(.tile, rect)").first();
  const colour = await code.evaluate((one) => {
    const { borderTopColor, stroke } = getComputedStyle(one);
    return one.matches("rect") ? stroke : borderTopColor;
  });
  expect(colour).toBe("rgb(152, 86, 0)");
});

test("the mark of an incident keeps the colour of its state in forced colours", async () => {
  const { page } = await site.visit({ path: "/openai", forcedColors: "active" });
  const colours = await page
    .locator(".incident")
    .evaluate((incident) => [
      getComputedStyle(incident, "::before").borderTopColor,
      getComputedStyle(incident.querySelector("summary") ?? incident, "::before").backgroundColor,
    ]);
  expect(colours).toContain("rgb(152, 86, 0)");
});

test("the end of a wire keeps the colour of its state in forced colours", async () => {
  const { page } = await site.visit({ path: "/openai", forcedColors: "active" });
  const colour = await page.locator(".needs").evaluate((needs) => {
    // One look draws the ends with their codes, and the other one as dots beside the rows.
    const drawn = [...needs.querySelectorAll(".diagram .degraded rect")].at(-1);
    if (drawn) return getComputedStyle(drawn).stroke;
    const row = needs.querySelector("li.degraded") ?? needs;
    return getComputedStyle(row, "::before").backgroundColor;
  });
  expect(colour).toBe("rgb(152, 86, 0)");
});

test("a link on the page about the data leads to its heading, below the bar", async () => {
  const { page } = await site.visit({ path: "/data", viewport: { width: 1280, height: 700 } });
  await page.getByRole("link", { name: "Figures" }).click();
  const heading = await page.getByRole("heading", { name: "Figures" }).boundingBox();
  const bar = await page.getByRole("banner").boundingBox();
  expect(heading?.y).toBeGreaterThan(bar?.height ?? Infinity);
  expect(heading?.y).toBeLessThan(700);
});

describe("the lists on the page about the data", () => {
  test("keep each word of an address on one line", async () => {
    const { page } = await site.visit({ path: "/data" });
    const address = { name: "health.aws.amazon.com/health/status", exact: true };
    expect(await page.getByRole("link", address).count()).toBe(1);
    for (const width of [320, 360, 375, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const broken = await page.evaluate(() =>
        [...document.querySelectorAll(".passage dd a")]
          .flatMap((link) => [...link.childNodes])
          .flatMap((node) =>
            [...(node.textContent ?? "").matchAll(/[^ ./-]+/g)].flatMap(({ 0: word, index }) => {
              const range = document.createRange();
              range.setStart(node, index);
              range.setEnd(node, index + word.length);
              return range.getClientRects().length > 1 ? [word] : [];
            }),
          ),
      );
      expect([width, broken]).toEqual([width, []]);
    }
  });

  test("have a line between them", async () => {
    const { page } = await site.visit({ path: "/data" });
    const lines = await page.evaluate(() =>
      [...document.querySelectorAll(".passage dl + dl")].map(
        (list) => getComputedStyle(list).borderTopStyle,
      ),
    );
    expect(lines).toEqual(["solid", "solid"]);
  });
});

describe("the page about contact", () => {
  const POLLED = at(13, 32).toISOString();
  beforeEach(() => {
    const field = '<label for="field">Name</label><input id="field" />';
    const headers = { "Content-Type": "text/html" };
    site.content.contact = () => new Response(field, { headers });
  });
  afterEach(() => {
    delete site.content.contact;
  });

  /** Lets the page ask for its newest version. */
  const refresh = async (page: Page) => {
    const answered = page.waitForResponse((response) => response.url().endsWith("/contact"));
    const { now = READER.now } = site.content;
    site.content.now = new Date(now.getTime() + 61_000);
    await page.clock.runFor(61_000);
    await answered;
  };

  test("keeps what a visitor and a script put into it while the rest comes up to date", async () => {
    const { page } = await site.visit({ path: "/contact" });
    await page.getByLabel("Name").fill("Jane");
    await page.locator(".contact").evaluate((part) => {
      part.append("One line");
    });
    site.content.data = { ...dataFor("quiet"), polledAt: POLLED };
    await refresh(page);
    await page.locator(`[data-polled="${POLLED}"]`).waitFor();
    expect(await page.getByLabel("Name").inputValue()).toBe("Jane");
    expect(await page.locator(".contact").innerText()).toContain("One line");
  });

  test("stays open when the site has a new version", async () => {
    const { page } = await site.visit({ path: "/contact" });
    await page.getByLabel("Name").fill("Jane");
    await page.route("**/contact", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/\/assets\/\w+\.js/, "/assets/new.js");
      await route.fulfill({ response, body });
    });
    // A page that loads again after the first answer is empty at the second one.
    await refresh(page);
    await refresh(page);
    expect(await page.getByLabel("Name").inputValue()).toBe("Jane");
  });
});

test("an address without a page keeps quiet about the connection, and offers the search", async () => {
  const { page } = await site.visit({ path: "/nowhere", timezoneId: "Asia/Tokyo" });
  await page.waitForLoadState("networkidle");
  expect(await page.locator("[data-lost]").isVisible()).toBe(false);
  await page.locator("main").getByRole("button", { name: "Search providers and pages" }).click();
  expect(await page.getByRole("dialog").isVisible()).toBe(true);
});
