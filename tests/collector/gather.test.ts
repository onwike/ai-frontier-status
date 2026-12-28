import { describe, expect, test, vi } from "vitest";
import { feedsOf, gatherAll, type Feed, type GatherOptions } from "../../src/collector/gather.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import workos from "../fixtures/feeds/statuspage/workos-all-clear.json?raw";

const NOW = new Date("2026-12-27T07:00:00Z");
const FEEDS = feedsOf(SEED_CATALOG);
const WORKOS: Feed = { format: "statuspage", url: "https://status.workos.com/api/v2/summary.json" };

const gatherOne = async (fetch: GatherOptions["fetch"]) => {
  const [gather] = await gatherAll([WORKOS], { fetch, now: () => NOW, timeoutMs: 50 });
  return gather;
};
const answer =
  (body: string, status = 200) =>
  () =>
    Promise.resolve(new Response(body, { status }));
const never = (signal: AbortSignal | null | undefined) =>
  new Promise<never>((_, reject) => {
    signal?.addEventListener("abort", () => {
      reject(signal.reason as Error);
    });
  });

test("every feed of the catalog is accounted for in each poll, whatever it answers", async () => {
  const answers = [answer(""), answer("", 503), () => Promise.reject(new TypeError("down"))];
  let calls = 0;
  const gathers = await gatherAll(FEEDS, {
    fetch: () => (answers[calls++ % answers.length] ?? answer(""))(),
    now: () => NOW,
  });
  expect(FEEDS.length).toBeGreaterThan(15);
  expect(gathers.map(({ url }) => url)).toEqual(FEEDS.map(({ url }) => url));
});

test("a feed that two pages share is read once", () => {
  const page = {
    url: "https://example.com/",
    namedBy: { url: "https://example.com/", checked: "2026-12-27" },
    feeds: [WORKOS],
  };
  expect(feedsOf({ pages: { a: page, b: page }, providers: [], platforms: [] })).toEqual([WORKOS]);
});

test("a page that no provider names isn't read", () => {
  const page = { url: "https://example.com/", namedBy: null, feeds: [WORKOS] };
  expect(feedsOf({ pages: { a: page }, providers: [], platforms: [] })).toEqual([]);
});

test("at most six requests wait for an answer at once", async () => {
  let open = 0;
  let most = 0;
  await gatherAll(FEEDS, {
    fetch: async () => {
      most = Math.max(most, ++open);
      await new Promise((resolve) => setTimeout(resolve, 5));
      open -= 1;
      return new Response("");
    },
    now: () => NOW,
  });
  expect(most).toBe(6);
});

describe("one feed", () => {
  test("a good answer is read", async () => {
    const gather = await gatherOne(answer(workos));
    expect(gather).toMatchObject({ url: WORKOS.url, at: NOW, outcome: "read" });
    expect(gather?.outcome === "read" && gather.reading.states.size).toBeGreaterThan(0);
  });

  test.each(["", "<html></html>", "{}", '{"components":[]}'])(
    "a malformed answer with status 200 is flagged and carries no reading: %j",
    async (body) => {
      const gather = await gatherOne(answer(body));
      expect(gather).toMatchObject({ outcome: "malformed" });
      expect(gather).not.toHaveProperty("reading");
    },
  );

  test.each([403, 429, 500])("status %i is refused, and its body is kept", async (status) => {
    expect(await gatherOne(answer(workos, status))).toEqual({
      url: WORKOS.url,
      at: NOW,
      outcome: "refused",
      status,
      detail: `HTTP ${String(status)}`,
      body: workos,
    });
  });

  test("an answer above 8 MB is malformed, and the rest of it stays unread", async () => {
    const [megabyte, end] = [new Uint8Array(1024 * 1024).fill(32), 20];
    let sent = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(stream) {
        stream.enqueue(sent === 0 ? new TextEncoder().encode(workos) : megabyte);
        sent += 1;
        if (sent > end) stream.close();
      },
      cancel,
    });
    const gather = await gatherOne(() => Promise.resolve(new Response(body)));
    expect(gather).toEqual({
      url: WORKOS.url,
      at: NOW,
      outcome: "malformed",
      detail: "The answer is longer than 8 MB.",
      body: "",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(sent).toBeLessThan(end);
  });

  test("an answer up to 8 MB is read, without the mark of its byte order", async () => {
    const size = 8 * 1024 * 1024 - new TextEncoder().encode(`\ufeff${workos}`).length;
    const gather = await gatherOne(answer(`\ufeff${workos}${" ".repeat(size)}`));
    expect(gather?.outcome).toBe("read");
    expect(gather?.body?.startsWith("{")).toBe(true);
  });

  test("a feed that never answers times out", async () => {
    expect(await gatherOne((_, { signal }) => never(signal))).toMatchObject({ outcome: "timeout" });
  });

  test("a feed that stops halfway through its answer times out", async () => {
    const gather = await gatherOne((_, { signal }) => {
      const body = new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode("{"));
          signal?.addEventListener("abort", () => {
            stream.error(signal.reason);
          });
        },
      });
      return Promise.resolve(new Response(body));
    });
    expect(gather).toMatchObject({ outcome: "timeout" });
  });

  test("a failed connection is unreachable, and its message stays out of the record", async () => {
    const gather = await gatherOne(() => Promise.reject(new TypeError("secret-host refused")));
    expect(gather).toMatchObject({ outcome: "unreachable", detail: "The connection failed." });
  });
});
