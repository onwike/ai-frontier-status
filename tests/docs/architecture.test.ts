import { expect, test } from "vitest";
import { inWords } from "../../src/domain/posture.ts";
import { blocksOf, matches, read } from "./markdown.ts";
import { bindingsOf, KINDS, NAMES, PARTS, workerOf } from "./workers.ts";

const PATH = "docs/architecture.md";

const sectionOf = (heading = ""): string =>
  read(PATH)
    .split("\n## ")
    .find((text) => text.startsWith(`${heading}\n`)) ?? "";

/** The words in the boxes of the drawing under a heading. */
const boxesUnder = (heading?: string): string[] => matches(sectionOf(heading), /\[\(?([^\])]+)/g);

/** The Workers that a part calls. */
const calledBy = (part: string) => workerOf(part).services?.map(({ service }) => service) ?? [];

test("the overview is the drawing of the README", () => {
  const [ofReadme = ""] = blocksOf(read("README.md"), "mermaid");
  expect(ofReadme).toContain("flowchart");
  expect(blocksOf(read(PATH), "mermaid")[0]).toBe(ofReadme);
});

test.each(PARTS)(
  "the drawing of the %s shows the storage and the services that it opens",
  (part) => {
    const targets = bindingsOf(part).map(([, target]) => target);
    const opened = new Set(targets.filter((target) => !calledBy(part).includes(target)));
    const drawn = boxesUnder(NAMES[part])
      .flatMap((box) => box.split(/, | and /))
      .filter((word) => Object.values(KINDS).includes(word));
    expect(drawn.toSorted()).toEqual([...opened].toSorted());
  },
);

test.each(PARTS)("the drawing of the %s counts its schedules", (part) => {
  const { crons = [] } = workerOf(part).triggers;
  const count = `${inWords(crons.length)} schedule${crons.length === 1 ? "" : "s"}`;
  const drawn = boxesUnder(NAMES[part]).filter((box) => box.includes("schedule"));
  expect(drawn.map((box) => box.toLowerCase())).toEqual(crons.length > 0 ? [count] : []);
});

test.each(PARTS)("the drawing of the %s shows emails if the part sends them", (part) => {
  const sends = workerOf(part).secrets?.required?.includes("RESEND_API_KEY") ?? false;
  expect(boxesUnder(NAMES[part]).some((box) => /emails$/i.test(box))).toBe(sends);
});

test("the site's files reach visitors past the Worker, as set in the Wrangler file", () => {
  expect(workerOf("site").assets?.run_worker_first).not.toBe(true);
  expect(sectionOf("Public site")).toContain("pictures] --> visitors");
});

test("the console leads to the collector, and the contact page to the Worker that the site calls", () => {
  expect(calledBy("admin")).toEqual([workerOf("collector").name]);
  expect(boxesUnder("Console")).toContain("Collector");
  expect(calledBy("site")).toEqual([boxesUnder("Contact page").at(-1)]);
});
