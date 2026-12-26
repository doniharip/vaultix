import { mkdirSync } from "node:fs";
import { MIGRATIONS } from "./migrations.ts";

type Row = Record<string, any>;
export interface Queries {
  query(text: string, params?: unknown[]): Promise<{ rows: Row[] }>;
}
export interface Db extends Queries {
  transaction<T>(task: (tx: Queries) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** PostgreSQL yang berjalan di dalam Node.js. Tanpa folder, isinya hanya di memori (untuk test). */
async function openLocal(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const pg = await PGlite.create(dir);
  return {
    query: (text, params) => pg.query<Row>(text, params),
    transaction: (task) => pg.transaction((tx) => task({ query: (text, params) => tx.query<Row>(text, params) })) as Promise<any>,
    close: () => pg.close(),
  };
}

async function openServer(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10_000 });
  // Koneksi menganggur yang diputus server tidak boleh mematikan backend. Pool membuat koneksi baru sendiri.
  pool.on("error", (error) => console.error(`database: ${error.message}`));
  return {
    query: (text, params) => pool.query(text, params),
    async transaction(task) {
      const client = await pool.connect();
      let broken: Error | undefined;
      try {
        await client.query("BEGIN");
        const result = await task(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch((e: Error) => (broken = e));
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

/** Membuka database lalu menjalankan perubahan tabel yang belum pernah dijalankan. */
export async function openDb({ url, dir }: { url?: string; dir?: string } = {}): Promise<Db> {
  const db = url ? await openServer(url) : await openLocal(dir);
  try {
    await db.transaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(84532)");
      await tx.query("CREATE TABLE IF NOT EXISTS migrations (version int PRIMARY KEY)");
      const { rows } = await tx.query("SELECT coalesce(max(version), 0) AS version FROM migrations");
      for (let version = Number(rows[0]!.version); version < MIGRATIONS.length; version++) {
        for (const statement of MIGRATIONS[version]!) await tx.query(statement);
        await tx.query("INSERT INTO migrations VALUES ($1)", [version + 1]);
      }
    });
  } catch (error) {
    await db.close();
    throw error;
  }
  return db;
}
