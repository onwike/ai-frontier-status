import { applyD1Migrations, reset, type D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";

const bindings = env as unknown as {
  DB: D1Database;
  SNAPSHOTS: R2Bucket;
  PAGES: KVNamespace;
  MIGRATIONS: D1Migration[];
};
export const { DB, SNAPSHOTS, PAGES, MIGRATIONS } = bindings;

beforeEach(async () => {
  await reset();
  await applyD1Migrations(DB, MIGRATIONS);
});

export async function rows<T>(query: string): Promise<T[]> {
  return (await DB.prepare(query).all<T>()).results;
}

/** Stores a setting the way the admin console does, or takes it away. */
export async function setting(name: string, value: unknown): Promise<void> {
  await DB.prepare("DELETE FROM settings WHERE name = ?").bind(name).run();
  if (value === undefined) return;
  await DB.prepare("INSERT INTO settings (name, value, changed_at) VALUES (?, ?, '2026-12-27')")
    .bind(name, JSON.stringify(value))
    .run();
}
