import type { Locator, Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { OWNER } from "../admin/access.ts";
import { MESSAGE, PAYLOADS } from "../pages/messages.ts";
import { openConsole, type Console } from "./console.ts";
import { scan, spacingFaults } from "./scan.ts";

const SAM = { name: "Sam Rivera", company: "", message: MESSAGE.message.repeat(20) };

let site: Console;
beforeAll(async () => {
  site = await openConsole();
  const at = "2026-12-17T18:30:00.000Z";
  const url = "https://status.example.com/api/v2/components.json";
  const problem = "components[12].status holds an unknown word.";
  await site.query("INSERT INTO polls (scheduled_at, started_at) VALUES (?1, ?1)", at);
  await site.query("INSERT INTO gathers VALUES (?1, ?2, ?1, 'malformed', ?3)", at, url, problem);
  await site.query(
    "INSERT INTO alarms (kind, subject, raised_at) VALUES ('stale source', ?, ?)",
    url,
    at,
  );
  await site.query(
    `INSERT INTO findings (worker, level, pattern, message, first_at, last_at, count)
     VALUES ('ai-frontier-status-collector', 'error', '', ?1, ?2, ?2, 1)`,
    `D1_ERROR: ${"unbroken".repeat(36)}`,
    at,
  );
  await site.query(
    `INSERT INTO real_requests (provider, hour, model, sent_at, nanos, problem)
     VALUES ('perplexity', ?1, 'perplexity/hydra-1-flash', ?1, 1, ?2)`,
    at,
    "unreachable: The connection failed.",
  );
});
beforeEach(async () => {
  await site.query("DELETE FROM settings");
  await site.query("DELETE FROM audit");
  await site.receive({}, SAM);
});
afterEach(() => site.leave());
afterAll(() => site.close());

const look = (page: Page, name: string) => page.getByRole("radio", { name });
const confirmation = (page: Page) => page.getByRole("status").first();
const CONFIRMED = "Orbit is on, and visitors will see it in about two minutes.";
const changes = () => site.query("SELECT who, name, new FROM audit");
const TO_ORBIT = [{ who: OWNER, name: "look", new: '"orbit"' }];

test("a scan finds no fault at any width in either theme", async () => {
  await site.query("INSERT INTO settings VALUES ('monthly-limit', '25', '2026-12-17')");

  await site.receive({}, SAM, null, ...Array.from({ length: 49 }, () => ({})));
  const { page, problems } = await site.visit({ reducedMotion: "reduce" });
  await look(page, "Orbit").check();
  await page.getByText(CONFIRMED).waitFor();
  expect(await page.locator("#submissions tbody tr").count()).toBe(1);
  expect(await page.locator("#diagnostics tbody tr").count()).toBe(4);
  expect([...(await scan(page)), ...problems]).toEqual([]);
});

test("the skip link leads past the menu", async () => {
  const { page } = await site.visit();
  for (const key of ["Tab", "Enter", "Tab"]) await page.keyboard.press(key);
  expect(await page.locator("main a:focus").count()).toBe(1);
});

test("the console still fits when a reader spaces the text out", async () => {
  const { page } = await site.visit({ reducedMotion: "reduce" });
  expect(await spacingFaults(page)).toEqual([]);
});

describe("the look", () => {
  test("changes in place, and a screen reader hears it", async () => {
    const { page, problems } = await site.visit();
    await page.evaluate(() => void Object.assign(window, { marked: true }));
    expect(await look(page, "Chart").isChecked()).toBe(true);
    expect(await confirmation(page).textContent()).toBe("");

    await look(page, "Chart").press("ArrowRight");

    await expect.poll(() => confirmation(page).textContent()).toBe(CONFIRMED);
    expect(await look(page, "Orbit").isChecked()).toBe(true);
    expect(await page.evaluate(() => document.activeElement?.getAttribute("value"))).toBe("orbit");
    expect(await page.evaluate(() => "marked" in window)).toBe(true);
    expect(await changes()).toEqual(TO_ORBIT);
    expect(problems).toEqual([]);
  });

  test("goes back to the one that is on when a change doesn't go through", async () => {
    const { page } = await site.visit();
    await page.route("**/look", (route) => route.fulfill({ status: 500 }));
    await look(page, "Orbit").check();
    await expect.poll(() => look(page, "Chart").isChecked()).toBe(true);
    expect(await changes()).toEqual([]);
  });

  test("changes without a script, with a key", async () => {
    const { page } = await site.visit({ javaScriptEnabled: false });
    await look(page, "Orbit").check();
    await page.locator("#look").getByRole("button", { name: "Save" }).click();
    await page.getByText(CONFIRMED).waitFor();
    expect(new URL(page.url()).hash).toBe("#look");
    expect(await look(page, "Orbit").isChecked()).toBe(true);
    expect(await changes()).toEqual(TO_ORBIT);
  });
});

describe("a message", () => {
  const messages = (page: Page) => page.locator("#submissions li");
  const first = (page: Page) => messages(page).filter({ hasText: "Jordan Lee" });
  const REMOVE = "Delete the message from Jordan Lee";

  test("goes with the second key, and the focus moves to the heading", async () => {
    const { page, problems } = await site.visit();
    expect(await messages(page).count()).toBe(2);
    await first(page).locator("summary").press("Enter");
    expect(await messages(page).count()).toBe(2);
    await first(page).getByRole("button", { name: REMOVE }).press("Enter");
    await expect.poll(() => first(page).count()).toBe(0);
    expect(await messages(page).count()).toBe(1);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("submissions-name");
    expect(problems).toEqual([]);
  });

  test("goes without a script too", async () => {
    const { page } = await site.visit({ javaScriptEnabled: false });
    expect(await first(page).getByRole("button", { name: REMOVE }).isVisible()).toBe(false);
    await first(page).locator("summary").click();
    await first(page).getByRole("button", { name: REMOVE }).click();
    await expect.poll(() => first(page).count()).toBe(0);
    expect(new URL(page.url()).hash).toBe("#submissions");
  });

  test("goes from the older ones too, and the whole console comes back", async () => {
    await site.receive(...Array.from({ length: 52 }, () => ({})));
    const { page, problems } = await site.visit();
    const older = page.getByRole("link", { name: "Older submissions" });
    await older.click();
    await expect.poll(() => messages(page).count()).toBe(2);
    expect(await page.getByRole("switch").count()).toBe(0);
    await messages(page).last().locator("summary").click();
    await messages(page).last().getByRole("button", { name: REMOVE }).click();
    await expect.poll(() => messages(page).count()).toBe(50);
    expect(await page.getByRole("switch").count()).toBe(3);
    await older.click();
    await expect.poll(() => messages(page).count()).toBe(1);
    await page.getByRole("link", { name: "Contact submissions" }).click();
    await expect.poll(() => messages(page).count()).toBe(50);
    expect(problems).toEqual([]);
  });

  test("on a page that has none any more leads back to the newest", async () => {
    await site.receive(...Array.from({ length: 51 }, () => ({})));
    const { page } = await site.visit({ javaScriptEnabled: false });
    await page.getByRole("link", { name: "Older submissions" }).click();
    await messages(page).last().locator("summary").click();
    await messages(page).last().getByRole("button", { name: REMOVE }).click();
    await expect.poll(() => messages(page).count()).toBe(50);
    await page.goBack();
    await expect.poll(() => messages(page).count()).toBe(50);
  });

  test("keeps the place of a reader who clicks into it and goes on with the keys", async () => {
    const { page } = await site.visit();
    const last = messages(page).last();
    await last.locator(".submission-text").click();
    await page.keyboard.press("Tab");
    expect(await last.locator("a:focus").getAttribute("aria-label")).toBe("Reply to Sam Rivera");
  });

  test.each([1280, 390, 320])("has its time at the right end of its head, %i px", async (width) => {
    const { page } = await site.visit({ viewport: { width, height: 900 } });
    const head = first(page).locator(".submission-head");
    const gaps = await head.evaluate((one) => {
      const { top, right } = one.getBoundingClientRect();
      const [subject, time] = [...one.children].map((part) => part.getBoundingClientRect());
      return { above: (subject?.top ?? 0) - top, beside: right - (time?.right ?? 0) };
    });
    expect(gaps).toEqual({ above: 0, beside: 0 });
    const subject = head.getByRole("heading", { name: MESSAGE.subject });
    expect(await subject.evaluate((one) => getComputedStyle(one).fontSize)).toBe("16px");
  });

  test("does nothing in the page, whatever its fields hold", async () => {
    const hostile = PAYLOADS.map((text) =>
      Object.fromEntries(Object.keys(MESSAGE).map((field) => [field, text])),
    );
    await site.receive(...hostile);
    const { page, problems } = await site.visit();
    expect(await messages(page).count()).toBe(PAYLOADS.length);
    for (const summary of await page.locator("#submissions summary").all()) await summary.click();
    const found = await page.evaluate(() => ({
      hit: "hit" in window,
      links: [...document.links].map(({ href }) => href),
      others: document.querySelectorAll("#submissions :is(script, style, img, iframe, svg, math)")
        .length,
    }));
    expect(found).toEqual({ hit: false, links: expect.any(Array) as string[], others: 0 });
    const own = new URL(page.url()).origin;
    const foreign = found.links.filter((link) => !link.startsWith(`${own}/`));
    expect(foreign).toHaveLength(1);
    expect(problems).toEqual([]);
  });
});

describe("a switch", () => {
  const summaries = (page: Page) => page.getByRole("switch", { name: "AI summaries" });
  const isOn = (page: Page) => summaries(page).getAttribute("aria-checked");
  const OFF = [{ who: OWNER, name: "summaries", new: "false" }];

  test("turns in place", async () => {
    const { page, problems } = await site.visit();
    await page.evaluate(() => void Object.assign(window, { marked: true }));
    expect(await isOn(page)).toBe("true");
    await summaries(page).press("Space");
    await expect.poll(() => isOn(page)).toBe("false");
    expect(await changes()).toEqual(OFF);
    expect(await summaries(page).evaluate((key) => key === document.activeElement)).toBe(true);
    await summaries(page).press("Space");
    await expect.poll(() => isOn(page)).toBe("true");
    expect(await page.evaluate(() => "marked" in window)).toBe(true);
    expect(problems).toEqual([]);
  });

  test("turns without a script", async () => {
    const { page } = await site.visit({ javaScriptEnabled: false });
    await summaries(page).click();
    await expect.poll(() => isOn(page)).toBe("false");
    expect(new URL(page.url()).hash).toBe("#summaries");
    expect(await changes()).toEqual(OFF);
  });

  test("that is locked opens in place as soon as there's a limit", async () => {
    const { page, problems } = await site.visit();
    await page.evaluate(() => void Object.assign(window, { marked: true }));
    const locked = page.getByRole("switch", { name: "Real-request probes" });
    expect(await locked.isDisabled()).toBe(true);
    await page.getByRole("spinbutton", { name: "Monthly limit" }).fill("25");
    await page.keyboard.press("Enter");
    await expect.poll(() => locked.isEnabled()).toBe(true);
    expect(await locked.getAttribute("aria-checked")).toBe("false");
    await locked.press("Space");
    await expect.poll(() => locked.getAttribute("aria-checked")).toBe("true");
    expect(await page.evaluate(() => "marked" in window)).toBe(true);
    expect(problems).toEqual([]);
  });
});

describe("the monthly limit", () => {
  const limit = (page: Page) => page.getByRole("spinbutton", { name: "Monthly limit" });
  const save = (page: Page) => page.locator("#monthly-limit").getByRole("button", { name: "Save" });
  const saved = (...limits: string[]) =>
    limits.map((dollars) => ({ who: OWNER, name: "monthly-limit", new: dollars }));

  test("goes in with its key or with Enter, and not before", async () => {
    const { page, problems } = await site.visit();
    await page.evaluate(() => void Object.assign(window, { marked: true }));
    expect(await limit(page).inputValue()).toBe("");
    await limit(page).fill("30");
    await limit(page).blur();
    await limit(page).fill("25");
    await save(page).click();
    await expect.poll(changes).toEqual(saved("25"));
    await limit(page).fill("40");
    await limit(page).press("Enter");
    await expect.poll(changes).toEqual(saved("25", "40"));
    expect(await page.evaluate(() => "marked" in window)).toBe(true);
    await page.reload();
    expect(await limit(page).inputValue()).toBe("40");
    expect(problems).toEqual([]);
  });

  test("stays in the field while it's out of its range", async () => {
    const { page } = await site.visit();
    for (const dollars of ["", "0", "1001", "2.5"]) {
      await limit(page).fill(dollars);
      await save(page).click();
      expect(await limit(page).evaluate((field) => field.matches(":invalid"))).toBe(true);
    }
    await limit(page).fill("1000");
    await save(page).click();
    await expect.poll(changes).toEqual(saved("1000"));
  });

  test("goes back to the one that is set when another one doesn't go through", async () => {
    await site.query("INSERT INTO settings VALUES ('monthly-limit', '25', '2026-12-17')");
    const { page } = await site.visit();
    await page.route("**/monthly-limit", (route) => route.fulfill({ status: 500 }));
    await limit(page).fill("30");
    await save(page).click();
    await expect.poll(() => limit(page).inputValue()).toBe("25");
  });

  test("gives way to the one that is set as soon as another setting changes", async () => {
    await site.query("INSERT INTO settings VALUES ('monthly-limit', '25', '2026-12-17')");
    const { page } = await site.visit();
    await limit(page).fill("30");
    await site.query("UPDATE settings SET value = '40' WHERE name = 'monthly-limit'");
    await page.getByRole("switch", { name: "AI summaries" }).click();
    await expect.poll(() => limit(page).inputValue()).toBe("40");
  });

  test("shows all of its digits at every width", async () => {
    await site.query("INSERT INTO settings VALUES ('monthly-limit', '1000', '2026-12-17')");
    const { page } = await site.visit();
    const cut: number[] = [];
    for (let width = 320; width <= 1280; width += 10) {
      await page.setViewportSize({ width, height: 900 });
      const isCut = await limit(page).evaluate((field) => field.scrollWidth > field.clientWidth);
      if (isCut) cut.push(width);
    }
    expect(cut).toEqual([]);
  });

  test("goes in without a script", async () => {
    const { page } = await site.visit({ javaScriptEnabled: false });
    await limit(page).fill("25");
    await save(page).click();
    await page.waitForURL("**/#monthly-limit");
    expect(await limit(page).inputValue()).toBe("25");
    expect(await changes()).toEqual(saved("25"));
  });
});

describe("the emails", () => {
  const hour = (page: Page) => page.getByRole("combobox", { name: "Daily digest" });
  const AT_SIX = [{ who: OWNER, name: "digest-hour", new: "18" }];

  test("a test alarm goes out at the press of a key, and a screen reader hears it", async () => {
    const { page, problems } = await site.visit();
    const line = page.getByRole("status").last();
    expect(await line.textContent()).toBe("");
    await page.getByRole("button", { name: "Send a test alarm" }).press("Enter");
    await expect.poll(() => line.textContent()).toBe("Test alarm at 1:31 PM: Sent.");
    expect(problems).toEqual([]);
  });

  test("the digest gets another hour in place", async () => {
    const { page } = await site.visit();
    expect(await hour(page).inputValue()).toBe("8");
    await hour(page).selectOption("6:00 PM Eastern");
    await expect.poll(changes).toEqual(AT_SIX);
    await page.reload();
    expect(await hour(page).inputValue()).toBe("18");
  });

  test("both work without a script, and lead back to their place", async () => {
    const { page } = await site.visit({ javaScriptEnabled: false });
    await page.getByRole("button", { name: "Send a test alarm" }).click();
    await page.getByText(/^Test alarm at .+: Sent\.$/).waitFor();
    expect(new URL(page.url()).hash).toBe("#test-alarm");
    await site.query("DELETE FROM audit");
    await hour(page).selectOption("6:00 PM Eastern");
    await page.locator("#digest-hour").getByRole("button", { name: "Save" }).click();
    await expect.poll(changes).toEqual(AT_SIX);
    expect(new URL(page.url()).hash).toBe("#digest-hour");
  });
});

test("the keys for a reply and a test alarm stand out from the others", async () => {
  const { page } = await site.visit();
  const drawn = (key: Locator) =>
    key.evaluate((one) => {
      const { fontSize, backgroundColor, color } = getComputedStyle(one);
      return [one.getBoundingClientRect().height, fontSize, backgroundColor, color];
    });
  const reply = await drawn(page.getByRole("link", { name: "Reply to Jordan Lee" }));
  const alarm = await drawn(page.getByRole("button", { name: "Send a test alarm" }));
  const remove = await drawn(page.locator("#submissions summary").first());
  expect(reply).toEqual([44, "14px", "rgb(255, 255, 255)", "rgb(10, 14, 22)"]);
  expect(alarm).toEqual(reply);
  expect(remove).toEqual([44, "13px", "rgba(0, 0, 0, 0)", "rgb(53, 62, 78)"]);
});

test("the console gives its times in the reader's own zone", async () => {
  await site.query(
    `INSERT INTO audit (at, who, name, old, new)
     VALUES ('2026-12-17T18:00:00.000Z', 'x', 'look', '"orbit"', '"chart"')`,
  );
  const { page } = await site.visit({ timezoneId: "Asia/Tokyo" });
  await page.getByText("Last changed Dec 18 at 3:00 AM, from Orbit to Chart.").waitFor();
});

test("with a script a choice needs no key, and without one the console has no theme to choose", async () => {
  const keys = async (javaScriptEnabled: boolean) => {
    const { page } = await site.visit({ javaScriptEnabled, colorScheme: "light" });
    return { page, names: await page.getByRole("button").evaluateAll(namesOf) };
  };
  const namesOf = (all: Element[]) =>
    all.map((one) => one.getAttribute("aria-label") ?? one.textContent.trim());
  expect((await keys(false)).names).toEqual(["Save", "Save", "Send a test alarm", "Save"]);
  const { page, names } = await keys(true);
  const themes = ["Day theme", "Night theme", "System theme"];
  expect(names).toEqual([...themes, "Save", "Send a test alarm"]);
  await page.getByRole("button", { name: "Night theme" }).click();
  await page.getByRole("button", { name: "Night theme", pressed: true }).waitFor();
  await page.reload();
  const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  expect(scheme).toBe("dark");
});
