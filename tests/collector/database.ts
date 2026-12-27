import { applyD1Migrations, reset, type D1Migration } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach } from "vitest";

const bindings = env as unknown as {
  DB: D1Database;
  SNAPSHOTS: R2Bucket;
  MIGRATIONS: D1Migration[];
};
export const { DB, SNAPSHOTS } = bindings;

beforeEach(async () => {
  await reset();
  await applyD1Migrations(DB, bindings.MIGRATIONS);
});

export async function rows<T>(query: string): Promise<T[]> {
  return (await DB.prepare(query).all<T>()).results;
}
