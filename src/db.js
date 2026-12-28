/*
  One small interface over two databases:
  - DATABASE_URL set: a PostgreSQL server.
  - DATABASE_URL empty: PGlite, which is PostgreSQL running inside this process.

  db.query(sql, params) returns the rows. db.tx(fn) runs fn(query) in a transaction.
*/
import { mkdir, readdir, readFile } from "node:fs/promises";

const MIGRATIONS_DIR = new URL("../db/migrations/", import.meta.url);
const DATE_OID = 1082;
const MIGRATION_LOCK = 4201;

export async function openDatabase({ databaseUrl, dataDir }) {
  const db = databaseUrl ? await openServer(databaseUrl) : await openEmbedded(dataDir);
  try {
    await migrate(db);
  } catch (error) {
    await db.close();
    throw error;
  }
  return db;
}

// Dates stay as "YYYY-MM-DD" text: a JavaScript Date would shift them by time zone.
async function openServer(connectionString) {
  const { default: pg } = await import("pg");
  const types = { getTypeParser: (oid, format) => (oid === DATE_OID ? String : pg.types.getTypeParser(oid, format)) };
  const pool = new pg.Pool({ connectionString, types });
  pool.on("error", (error) => console.error("Database connection lost:", error.message));

  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    async tx(fn) {
      const client = await pool.connect();
      let broken;
      try {
        await client.query("BEGIN");
        const result = await fn(async (sql, params) => (await client.query(sql, params)).rows);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch((rollbackError) => (broken = rollbackError));
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

async function openEmbedded(dataDir) {
  const { PGlite } = await import("@electric-sql/pglite");
  if (!dataDir.startsWith("memory://")) await mkdir(dataDir, { recursive: true });
  const lite = await PGlite.create(dataDir, { parsers: { [DATE_OID]: String } });
  // Without parameters, exec() is used because it accepts several statements, as migrations need.
  const run = (target) => async (sql, params) =>
    params ? (await target.query(sql, params)).rows : (await target.exec(sql)).at(-1)?.rows;

  return { query: run(lite), tx: (fn) => lite.transaction((tx) => fn(run(tx))), close: () => lite.close() };
}

async function migrate(db) {
  const files = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith(".sql")).sort();
  await db.tx(async (query) => {
    await query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
    await query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)");
    const applied = new Set((await query("SELECT name FROM schema_migrations")).map((row) => row.name));
    for (const name of files.filter((file) => !applied.has(file))) {
      await query(await readFile(new URL(name, MIGRATIONS_DIR), "utf8"));
      await query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
    }
  });
}
