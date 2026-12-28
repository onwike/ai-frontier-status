import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { CHANGES } from "../../src/admin/changes.ts";
import * as entry from "../../src/admin/index.ts";
import config from "../../wrangler.admin.jsonc?raw";
import {
  base64url,
  DOOR,
  makeKey,
  NOW,
  OWNER,
  partOf,
  publishKeys,
  tokenOf,
  type Key,
} from "./access.ts";
import { listen } from "./log.ts";
import { ENV, visit } from "./visit.ts";

let key: Key;
let asked: string[];
beforeAll(async () => {
  key = await makeKey("first");
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 });
  vi.spyOn(console, "warn").mockReturnValue();
  asked = await publishKeys(key);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const statusOf = async (...visited: Parameters<typeof visit>) => (await visit(...visited)).status;

test("the entry file exports the handler and what another Worker calls", () => {
  expect(Object.keys(entry).toSorted()).toEqual(["Messages", "default"]);
});

test("the configuration names every secret and keeps no log of single requests", () => {
  expect(config).toContain('"required": ["TEAM_DOMAIN", "POLICY_AUD", "SUBMISSIONS_PRIVATE_KEY"]');
  expect(config).toContain('"logs": { "enabled": true, "invocation_logs": false }');
});

test("the configuration sends every request through the Worker, assets included", () => {
  expect(config).toContain('"run_worker_first": true');
});

test("a valid token opens the door", async () => {
  expect(await statusOf(await tokenOf(key))).toBe(200);
  expect(await statusOf(await tokenOf(key, { aud: DOOR.POLICY_AUD }))).toBe(200);
});

describe("without a valid token every address answers 403 with an empty body", () => {
  const ADDRESSES = ["/", "/nowhere", "/assets/console.css", ...Object.keys(CHANGES)];

  test.each(ADDRESSES)("%s, also with a header that names a person", async (path) => {
    const files = vi.spyOn(ENV.ASSETS, "fetch");
    for (const headers of [{}, { "Cf-Access-Authenticated-User-Email": OWNER }]) {
      for (const method of ["GET", "HEAD", "POST", "DELETE"]) {
        const response = await visit(null, path, { method, headers });
        expect([response.status, await response.text()]).toEqual([403, ""]);
      }
    }
    expect([...asked, ...files.mock.calls]).toEqual([]);
  });
});

describe("the door stays closed for", () => {
  test.each([
    ["a token that has expired", { exp: NOW }],
    ["a token from the future", { nbf: NOW + 1 }],
    ["a token without an end", { exp: undefined }],
    ["a token without a beginning", { nbf: undefined }],
    ["another audience", { aud: ["another"] }],
    ["a token without an audience", { aud: undefined }],
    ["another issuer", { iss: "https://other.example.com" }],
    ["a token without a person", { email: undefined, common_name: "service" }],
    ["a token with an empty address", { email: "" }],
  ])("%s", async (_, claims) => {
    expect(await statusOf(await tokenOf(key, claims))).toBe(403);
  });

  test.each(["none", "RS512", "ES256", undefined])("the algorithm %s", async (alg) => {
    expect(await statusOf(await tokenOf(key, {}, { alg }))).toBe(403);
  });

  test("a signature made with the public key as a shared secret", async () => {
    const { n = "" } = (await crypto.subtle.exportKey("jwk", key.pair.publicKey)) as JsonWebKey;
    const hmac = { name: "HMAC", hash: "SHA-256" };
    const secret = await crypto.subtle.importKey("raw", new TextEncoder().encode(n), hmac, false, [
      "sign",
    ]);
    const [, body = ""] = (await tokenOf(key)).split(".");
    const content = `${partOf({ alg: "HS256", kid: key.id })}.${body}`;
    const made = await crypto.subtle.sign("HMAC", secret, new TextEncoder().encode(content));
    expect(await statusOf(`${content}.${base64url(new Uint8Array(made))}`)).toBe(403);
  });

  test("another key, under its own id or a known one", async () => {
    const other = await makeKey("other");
    expect(await statusOf(await tokenOf(other))).toBe(403);
    expect(await statusOf(await tokenOf({ ...other, id: key.id }))).toBe(403);
  });

  test("a valid token with other content under its signature", async () => {
    const [head = "", , signature = ""] = (await tokenOf(key)).split(".");
    const [, body = ""] = (await tokenOf(key, { email: "someone@example.com" })).split(".");
    expect(await statusOf(`${head}.${body}.${signature}`)).toBe(403);
  });

  test("anything that isn't a token", async () => {
    const valid = await tokenOf(key);
    for (const token of ["", "a", "a.b.c", "..", `${valid}.more`, valid.replace(/\.[^.]+$/, "")]) {
      expect(await statusOf(token)).toBe(403);
    }
  });

  test("a token that nobody can check, and the log names no part of it", async () => {
    const token = await tokenOf(await makeKey("unread"));
    const [head = "", body = "", signature = ""] = token.split(".");
    const unreadable = [token, `${head}.${body}`, `${body}.${head}.${signature}`, `!.${body}.a`];
    const log = listen();
    vi.stubGlobal("fetch", () => Promise.reject(new Error("The connection failed.")));
    for (const one of unreadable) expect(await statusOf(one)).toBe(403);
    expect(log.join("\n")).toContain("The connection failed.");
    for (const part of [head, body, signature, OWNER]) expect(log.join("\n")).not.toContain(part);
  });

  test.each(["", undefined])("everyone while the audience is %j", async (aud) => {
    const env = { ...ENV, POLICY_AUD: aud } as typeof ENV;
    expect(await statusOf(await tokenOf(key, { aud }), "/", {}, env)).toBe(403);
  });
});

describe("the team's keys", () => {
  test("have ten seconds to arrive", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout");
    const fetched = vi.fn(() => Promise.reject(new Error("The connection failed.")));
    vi.stubGlobal("fetch", fetched);
    expect(await statusOf(await tokenOf(await makeKey("slow")))).toBe(403);
    expect(limit).toHaveBeenCalledExactlyOnceWith(10_000);
    const signal = limit.mock.results[0]?.value as AbortSignal;
    expect(fetched).toHaveBeenCalledExactlyOnceWith(expect.anything(), { signal });
  });

  test("are read once, and again for an id that nobody knows", async () => {
    const [first, second] = [await makeKey("second"), await makeKey("third")];
    asked = await publishKeys(first);
    for (let turn = 0; turn < 3; turn += 1) expect(await statusOf(await tokenOf(first))).toBe(200);
    expect(asked).toEqual([`${DOOR.TEAM_DOMAIN}/cdn-cgi/access/certs`]);
    asked = await publishKeys(first, second);
    expect(await statusOf(await tokenOf(second))).toBe(200);
    expect(await statusOf(await tokenOf(first))).toBe(200);
    expect(asked).toHaveLength(1);
    expect(await statusOf(await tokenOf(await makeKey("fourth")))).toBe(403);
    expect(asked).toHaveLength(2);
  });

  test("keep the door closed as long as nobody can read them", async () => {
    const late = await makeKey("late");
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("{}", { status: 503 })));
    expect(await statusOf(await tokenOf(late))).toBe(403);
    vi.stubGlobal("fetch", () => Promise.reject(new Error("The connection failed.")));
    expect(await statusOf(await tokenOf(late))).toBe(403);
    await publishKeys(late);
    expect(await statusOf(await tokenOf(late))).toBe(200);
  });
});

test("every answer has the headers of the public pages, the policy in force and no copy anywhere", async () => {
  const token = await tokenOf(key);
  const answers = [
    [await visit(null), 403, "text/html; charset=utf-8"],
    [await visit(token), 200, "text/html; charset=utf-8"],
    [await visit(token, "/assets/console.css"), 200, "text/css; charset=utf-8"],
    [await visit(token, "/assets/nothing.css"), 404, "text/html; charset=utf-8"],
    [await visit(token, "/nowhere"), 404, "text/html; charset=utf-8"],
    [await visit(token, "/look", { method: "POST" }), 403, "text/html; charset=utf-8"],
  ] as const;
  for (const [answer, status, type] of answers) {
    expect(answer.status).toBe(status);
    expect(Object.fromEntries(answer.headers)).toEqual({
      "content-type": type,
      "cache-control": "no-store",
      "content-security-policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      "strict-transport-security": "max-age=31536000; includeSubDomains",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      "referrer-policy": "same-origin",
      "permissions-policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
      "cross-origin-opener-policy": "same-origin",
    });
  }
});
