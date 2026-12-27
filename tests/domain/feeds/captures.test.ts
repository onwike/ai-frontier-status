import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { FEED_READERS } from "../../../src/domain/feeds/readers.ts";
import { capture, CAPTURES, sourceOf } from "./captures.ts";

describe("Captured feeds", () => {
  test.each(CAPTURES)("%s still holds what its status page served", (path) => {
    const hash = createHash("sha256").update(capture(path)).digest("hex");
    expect(hash).toBe(sourceOf(path).sha256);
  });

  test.each(CAPTURES)("%s has its address and its capture time beside it", (path) => {
    const { url, capturedAt } = sourceOf(path);
    expect(new URL(url).protocol).toBe("https:");
    expect(new Date(capturedAt).toISOString()).toBe(capturedAt.replace("Z", ".000Z"));
  });

  test("every format has a capture, and every capture a format", () => {
    const captured = new Set(CAPTURES.map((path) => path.split("/")[0]));
    expect([...captured]).toEqual(Object.keys(FEED_READERS));
  });
});
