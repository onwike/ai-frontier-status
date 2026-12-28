import { applyD1Migrations, reset } from "cloudflare:test";
import { expect, test } from "vitest";
import { DB, MIGRATIONS, rows } from "./database.ts";

const migrate = (end: string) =>
  applyD1Migrations(
    DB,
    MIGRATIONS.filter(({ name }) => name < end),
  );

test("the alarms get a new kind and keep what they hold", async () => {
  await reset();
  await migrate("0018");
  await DB.batch([
    DB.prepare("INSERT INTO digests (day, closed_at) VALUES ('2026-12-26', '')"),
    DB.prepare(
      `INSERT INTO alarms (kind, subject, raised_at, cleared_at, digest) VALUES
       ('overdue job', 'poll', '2026-12-26T07:02:00Z', '2026-12-26T07:07:00Z', '2026-12-26'),
       ('stale source', 'a', '2026-12-27T07:02:00Z', NULL, NULL)`,
    ),
  ]);
  const held = await rows("SELECT * FROM alarms ORDER BY raised_at");
  await migrate("0019");
  expect(held).toHaveLength(2);
  expect(await rows("SELECT * FROM alarms ORDER BY raised_at")).toEqual(held);
  await DB.prepare(
    "INSERT INTO alarms (kind, subject, raised_at) VALUES ('slow job', 'poll', '')",
  ).run();
});

test("the absences begin with those on record", async () => {
  await reset();
  await migrate("0024");
  const insert = DB.prepare("INSERT INTO states (reference, scheduled_at, state) VALUES (?, ?, ?)");
  const states = {
    away: ["Operational", "Not listed", "Unknown"],
    back: ["Not listed", "Unknown", "Operational", "Operational"],
    twice: ["Not listed", "Operational", "Not listed", "Operational"],
    listed: ["Down", "Operational"],
  };
  await DB.batch(
    Object.entries(states).flatMap(([reference, all]) =>
      all.map((state, index) => insert.bind(reference, String(index), state)),
    ),
  );
  await migrate("0025");
  expect(await rows("SELECT * FROM absences ORDER BY reference")).toEqual([
    { reference: "away", back_at: null },
    { reference: "back", back_at: "2" },
    { reference: "twice", back_at: "3" },
  ]);
});
