import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";

// The ES module build of drizzle-kit/api fails to load, so this loads the CommonJS build.
const drizzleKit: typeof import("drizzle-kit/api") = createRequire(import.meta.url)(
  "drizzle-kit/api"
);

const client = new PGlite();

/** In-memory Postgres with the `batch` method that only the Neon driver has. */
export const testDb = Object.assign(drizzle(client, { schema }), {
  async batch(queries: PromiseLike<unknown>[]) {
    await client.exec("BEGIN");
    try {
      const results: unknown[] = [];
      for (const query of queries) results.push(await query);
      await client.exec("COMMIT");
      return results;
    } catch (err) {
      await client.exec("ROLLBACK");
      throw err;
    }
  },
});

/** Creates the tables of the app schema. */
export async function createTables(): Promise<void> {
  const { generateDrizzleJson, generateMigration } = drizzleKit;
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  for (const statement of statements) await client.exec(statement);
}
