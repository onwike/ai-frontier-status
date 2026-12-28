import { LOOKS } from "../../src/looks/looks.ts";
import type { PageData } from "../../src/pages/data.ts";
import { pageAt } from "../../src/site/pages.ts";
import { frameOf } from "../../src/pages/frame.ts";
import type { Records } from "../../src/pages/engineering-data.ts";
import { build, records, spending } from "../pages/records.ts";
import { READER } from "../pages/sample.ts";
import { dataFor } from "../pages/scenarios.ts";
import { compact } from "./markup.ts";

export const BOTH = ["chart", "orbit"];
export const OWNER = {
  name: "Jane Doe",
  about: "I’ve kept services running for ten years.",
  linkedin: "https://example.com/in",
  resume: "https://example.com/cv",
};

/** The markup of a page in one of the looks. */
export function drawn(
  look: string,
  path = "/",
  data: PageData | string = "quiet",
  recorded: Partial<Records> = { ...records(), build: build(), spending: spending() },
): string {
  const shown = LOOKS[look];
  if (shown === undefined) throw new Error(`There is no look ${look}.`);
  const given = typeof data === "string" ? dataFor(data) : data;
  const url = new URL(path, "https://status.example.com");
  const { address, draw } = pageAt(url, given, READER, OWNER, recorded);
  const frame = frameOf(given, READER, { owner: OWNER, version: undefined }, address);
  return compact(shown.frame(frame, draw(shown)).text);
}

export const count = (text: string, pattern: RegExp): number => text.match(pattern)?.length ?? 0;
