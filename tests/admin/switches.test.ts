import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { PAGES, rows } from "../collector/database.ts";
import { makeKey, NOW, OWNER, publishKeys, tokenOf } from "./access.ts";
import { send, visit } from "./visit.ts";

let token: string;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  const key = await makeKey("switches");
  await publishKeys(key);
  token = await tokenOf(key);
});
beforeEach(() => PAGES.put("settings", "{}"));
afterAll(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const audit = () => rows("SELECT who, name, old, new FROM audit ORDER BY id");
const isOn = async (name: string) =>
  new RegExp(`role="switch"\\s+aria-checked="(\\w+)"\\s+aria-labelledby="${name}-name"`).exec(
    await (await visit(token)).text(),
  )?.[1];

describe.each(["summaries", "alarm-emails"])("the switch for %s", (name) => {
  test("goes off and on again, with a row in the audit each time", async () => {
    expect(await isOn(name)).toBe("true");
    const response = await send(token, `/${name}`, { on: "false" });
    expect([response.status, response.headers.get("Location")]).toEqual([303, `/#${name}`]);
    expect(await isOn(name)).toBe("false");
    expect(await rows("SELECT name, value FROM settings")).toEqual([{ name, value: "false" }]);
    await send(token, `/${name}`, { on: "true" });
    expect(await isOn(name)).toBe("true");
    expect(await audit()).toEqual([
      { who: OWNER, name, old: "true", new: "false" },
      { who: OWNER, name, old: "false", new: "true" },
    ]);
  });

  test("stays as it is without a valid token or a clear word", async () => {
    expect((await send(null, `/${name}`, { on: "false" })).status).toBe(403);
    for (const on of ["", "off", "0"]) {
      expect((await send(token, `/${name}`, { on })).status).toBe(400);
    }
    expect((await send(token, `/${name}`, {})).status).toBe(400);
    expect(await audit()).toEqual([]);
  });

  test("is no concern of the public site", async () => {
    await send(token, `/${name}`, { on: "false" });
    expect(await PAGES.get("settings")).toBe("{}");
  });
});

test("nothing turns the locked switch", async () => {
  expect((await send(token, "/real-requests", { on: "true" })).status).toBe(404);
  expect(await isOn("real-requests")).toBe("false");
});
