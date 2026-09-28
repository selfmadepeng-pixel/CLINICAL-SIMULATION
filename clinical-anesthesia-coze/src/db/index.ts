import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { drizzle, type SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";
import * as schema from "./schema";
import { bootstrapSql } from "./bootstrap";

type Method = "run" | "all" | "values" | "get";

let sqlite: DatabaseSync | null = null;
let db: SqliteRemoteDatabase<typeof schema> | null = null;

export function databaseFile() {
  const dir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(process.cwd(), ".local-data");
  return path.join(dir, "anesthesia.sqlite");
}

function openSqlite() {
  if (sqlite) return sqlite;
  const candidates = [databaseFile(), path.join(os.tmpdir(), "anesthesia-local-data", "anesthesia.sqlite")];
  let lastError: unknown;
  for (const file of candidates) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const conn = new DatabaseSync(file);
      conn.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
      conn.exec(bootstrapSql);
      sqlite = conn;
      return sqlite;
    } catch (error) {
      lastError = error;
      console.warn(`sqlite_open_failed path=${file}`, error);
    }
  }
  throw lastError;
}

function execute(query: string, params: unknown[], method: Method) {
  const statement = openSqlite().prepare(query);
  const values = params as SQLInputValue[];
  if (method === "run") {
    statement.run(...values);
    return { rows: [] };
  }
  statement.setReturnArrays(true);
  if (method === "get") {
    const row = statement.get(...values);
    return { rows: (row ?? undefined) as unknown as unknown[] };
  }
  return { rows: statement.all(...values) as unknown as unknown[] };
}

export function getDb() {
  if (db) return db;
  db = drizzle(
    async (query, params, method) => execute(query, params, method),
    async (queries) => {
      const connection = openSqlite();
      connection.exec("BEGIN IMMEDIATE");
      try {
        const results = queries.map((item) => execute(item.sql, item.params, item.method));
        connection.exec("COMMIT");
        return results;
      } catch (error) {
        connection.exec("ROLLBACK");
        throw error;
      }
    },
    { schema },
  );
  return db;
}
