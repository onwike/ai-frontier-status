import { expect, test } from "vitest";
import { subjectsIn } from "../../src/pages/alarms.ts";
import { COPY } from "../../src/pages/copy.ts";
import { SEED_CATALOG } from "../../src/seed-catalog.ts";
import { read } from "./markdown.ts";

/** What the alarm's email calls each feed and each job. */
const NAMES = subjectsIn(SEED_CATALOG);
const { providers, platforms } = SEED_CATALOG;

test.each(["stale-source", "missing-source"])(
  "%s: the email has the provider or platform, and the console has the address",
  (runbook) => {
    const owners = [...providers, ...platforms].map(({ name }) => name);
    const feeds = [...NAMES].filter(([subject]) => subject.startsWith("https://"));
    expect(feeds.length).toBeGreaterThan(0);
    for (const [, name] of feeds) expect(owners).toContain(name);
    expect(read(`docs/runbooks/${runbook}.md`)).toContain(
      `the provider or platform in the alarm's email, and the feed's address in the operations console, under **${COPY.console.diagnostics.heading}**.`,
    );
  },
);

test.each(["overdue-job", "slow-job"])("%s: the email has the job", (runbook) => {
  for (const [job, name] of Object.entries(COPY.engineering.reliability.jobs))
    expect(NAMES.get(job)).toBe(name);
  expect(read(`docs/runbooks/${runbook}.md`)).toContain(
    "You'll find the job in the alarm's email.",
  );
});

test("missing-component: the console has the component", () => {
  expect(read("docs/runbooks/missing-component.md")).toContain(
    `You'll find the component's name, its id and the page in the operations console, under **${COPY.console.diagnostics.heading}**.`,
  );
});
