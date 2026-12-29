import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

export type Db = Database.Database;

/** Each entry upgrades the file by one version. Never edit an entry that has shipped; add a new one. */
const MIGRATIONS = [
  `
  CREATE TABLE counters (prefix TEXT PRIMARY KEY, n INTEGER NOT NULL);
  CREATE TABLE challenges (id TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE target_models (id TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE challenge_models (
    challenge_id TEXT NOT NULL REFERENCES challenges(id),
    model_id TEXT NOT NULL REFERENCES target_models(id),
    PRIMARY KEY (challenge_id, model_id)
  );
  CREATE TABLE scenarios (id TEXT PRIMARY KEY, parent TEXT NOT NULL REFERENCES challenges(id), doc TEXT NOT NULL);
  CREATE TABLE entries (id TEXT PRIMARY KEY, parent TEXT NOT NULL, doc TEXT NOT NULL);
  CREATE TABLE vectors (id TEXT PRIMARY KEY, parent TEXT NOT NULL REFERENCES scenarios(id), doc TEXT NOT NULL);
  CREATE TABLE lanes (id TEXT PRIMARY KEY, parent TEXT NOT NULL REFERENCES scenarios(id), doc TEXT NOT NULL);
  CREATE TABLE items (id TEXT PRIMARY KEY, parent TEXT NOT NULL REFERENCES lanes(id), doc TEXT NOT NULL);
  CREATE TABLE actions (id TEXT PRIMARY KEY, parent TEXT NOT NULL, doc TEXT NOT NULL);
  CREATE INDEX scenarios_parent ON scenarios(parent);
  CREATE INDEX entries_parent ON entries(parent);
  CREATE INDEX vectors_parent ON vectors(parent);
  CREATE INDEX lanes_parent ON lanes(parent);
  CREATE INDEX items_parent ON items(parent);
  CREATE INDEX actions_parent ON actions(parent);
  `,
  `
  CREATE TABLE pages (id TEXT PRIMARY KEY, parent TEXT NOT NULL REFERENCES challenges(id), doc TEXT NOT NULL);
  CREATE INDEX pages_parent ON pages(parent);
  `,
];

export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  const version = db.pragma("user_version", { simple: true }) as number;
  db.transaction(() => {
    MIGRATIONS.slice(version).forEach((sql) => db.exec(sql));
    db.pragma(`user_version = ${MIGRATIONS.length}`);
  })();
  return db;
}

export function newId(db: Db, prefix: string): string {
  const row = db
    .prepare(
      "INSERT INTO counters (prefix, n) VALUES (?, 1) ON CONFLICT (prefix) DO UPDATE SET n = n + 1 RETURNING n",
    )
    .get(prefix) as { n: number };
  return `${prefix}${row.n}`;
}

export const now = (): string => new Date().toISOString();

type Row = { doc: string };

/** A table of JSON records, listed in the order they were added. */
export function records<T extends { id: string }>(table: string, label: string) {
  const parse = (row: Row) => JSON.parse(row.doc) as T;
  return {
    insert(db: Db, record: T, parent?: string): T {
      const doc = JSON.stringify(record);
      if (parent === undefined) db.prepare(`INSERT INTO ${table} (id, doc) VALUES (?, ?)`).run(record.id, doc);
      else db.prepare(`INSERT INTO ${table} (id, parent, doc) VALUES (?, ?, ?)`).run(record.id, parent, doc);
      return record;
    },
    save(db: Db, record: T): T {
      db.prepare(`UPDATE ${table} SET doc = ? WHERE id = ?`).run(JSON.stringify(record), record.id);
      return record;
    },
    get(db: Db, id: string): T {
      const row = db.prepare(`SELECT doc FROM ${table} WHERE id = ?`).get(id) as Row | undefined;
      if (!row) throw new NotFound(`There is no ${label} ${id}.`);
      return parse(row);
    },
    all(db: Db): T[] {
      return (db.prepare(`SELECT doc FROM ${table} ORDER BY rowid`).all() as Row[]).map(parse);
    },
    under(db: Db, parent: string): T[] {
      return (db.prepare(`SELECT doc FROM ${table} WHERE parent = ? ORDER BY rowid`).all(parent) as Row[]).map(parse);
    },
  };
}

export class NotFound extends Error {}
