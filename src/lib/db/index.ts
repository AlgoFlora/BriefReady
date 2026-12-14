import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue, type SQLOutputValue } from "node:sqlite";
import { getConnectionString } from "@netlify/database";
import { Pool, type PoolClient } from "pg";

type Row = Record<string, SQLOutputValue>;
const transaction = new AsyncLocalStorage<{ client?: PoolClient }>();
let pool: Pool | undefined;
let sqlite: DatabaseSync | undefined;

export function usesPostgres() {
  return (
    process.env.NODE_ENV !== "test" &&
    Boolean(
      process.env.BRIEFREADY_HOSTED === "true" ||
      process.env.NETLIFY_DB_URL ||
      process.env.BRIEFREADY_POSTGRES_URL,
    )
  );
}

function postgres() {
  // Netlify selects the database branch for this deploy. Never fall back
  // to an ephemeral SQLite file if a hosted connection is missing.
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.BRIEFREADY_POSTGRES_URL || getConnectionString(),
      max: 3,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });
    pool.on("error", () => console.error("Idle PostgreSQL connection closed"));
  }
  return pool;
}

function localDatabase() {
  if (sqlite) return sqlite;
  const filename =
    process.env.BRIEFREADY_DB_PATH?.trim() || path.join(process.cwd(), "data", "workspaces.db");
  if (filename !== ":memory:") fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  try {
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
    db.exec(
      fs.readFileSync(
        path.join(process.cwd(), "netlify/database/migrations/0001_briefready.sql"),
        "utf8",
      ),
    );
    sqlite = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function resetDbForTests() {
  sqlite?.close();
  sqlite = undefined;
}

// SQLite shares a single connection. Serialize other requests until the
// current transaction settles, while allowing its own nested reads/writes.
let pending = Promise.resolve();
async function exclusive<T>(work: () => T | Promise<T>): Promise<T> {
  if (transaction.getStore()) return work();
  const previous = pending;
  let release!: () => void;
  pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

function prepare(sql: string) {
  // All statements here are fixed SQL. Only placeholders change dialect.
  let index = 0;
  const pgSql = sql.replace(/'[^']*'|\?/g, (token) => (token === "?" ? "$" + ++index : token));
  async function execute(mode: "get" | "all" | "run", args: SQLInputValue[]) {
    if (usesPostgres()) {
      const client = transaction.getStore()?.client ?? postgres();
      const result = await client.query<Row>(pgSql, args);
      return { rows: result.rows, changes: result.rowCount ?? 0 };
    }
    return exclusive(() => {
      const stmt = localDatabase().prepare(sql);
      if (mode === "run") return { rows: [], changes: Number(stmt.run(...args).changes) };
      if (mode === "get") {
        const row = stmt.get(...args);
        return { rows: row ? [row] : [], changes: 0 };
      }
      return { rows: stmt.all(...args), changes: 0 };
    });
  }
  return {
    async get(...args: SQLInputValue[]): Promise<Row | undefined> {
      return (await execute("get", args)).rows[0];
    },
    async all(...args: SQLInputValue[]) {
      return (await execute("all", args)).rows;
    },
    async run(...args: SQLInputValue[]) {
      return { changes: (await execute("run", args)).changes };
    },
  };
}

export function getDb() {
  return { prepare };
}

export async function atomic<T>(work: () => Promise<T>): Promise<T> {
  const parent = transaction.getStore();
  async function run(client?: PoolClient) {
    const exec = async (sql: string) => {
      if (client) await client.query(sql);
      else localDatabase().exec(sql);
    };
    await exec(parent ? "SAVEPOINT briefready_write" : client ? "BEGIN" : "BEGIN IMMEDIATE");
    try {
      const result = await transaction.run({ client }, work);
      await exec(parent ? "RELEASE SAVEPOINT briefready_write" : "COMMIT");
      return result;
    } catch (error) {
      await exec(parent ? "ROLLBACK TO SAVEPOINT briefready_write" : "ROLLBACK");
      if (parent) await exec("RELEASE SAVEPOINT briefready_write");
      throw error;
    }
  }
  if (parent) return run(parent.client);
  if (!usesPostgres()) return exclusive(() => run());
  const client = await postgres().connect();
  try {
    return await run(client);
  } finally {
    client.release();
  }
}
