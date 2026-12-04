import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const DATA_DIR = process.env.FINANCE_DATA_DIR ?? path.join(ROOT, 'data');
export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, 'finance.db');
export const dbExisted = fs.existsSync(DB_FILE);
export const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

type Params = SQLInputValue[];
export const all = <T = Record<string, unknown>>(sql: string, ...p: Params) => db.prepare(sql).all(...p) as T[];
export const get = <T = Record<string, unknown>>(sql: string, ...p: Params) => db.prepare(sql).get(...p) as T | undefined;
export const run = (sql: string, ...p: Params) => db.prepare(sql).run(...p);

let depth = 0;
export function transaction<T>(fn: () => T): T {
  if (depth > 0) return fn();
  depth++;
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    depth--;
  }
}

export function snapshot(label: string): string {
  const file = path.join(BACKUP_DIR, `${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

export function migrate() {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const done = new Set(all<{ version: string }>('SELECT version FROM schema_migrations').map((r) => r.version));
  const dir = path.join(import.meta.dirname, 'migrations');
  const pending = fs.readdirSync(dir).filter((f) => f.endsWith('.sql') && !done.has(f)).sort();
  if (!pending.length) return;
  if (done.size) console.log('Backup antes de migrar:', snapshot('pre-migration'));
  for (const f of pending) {
    transaction(() => {
      db.exec(fs.readFileSync(path.join(dir, f), 'utf8'));
      run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', f, new Date().toISOString());
    });
    console.log('Migração aplicada:', f);
  }
}

export const getSetting = (key: string) => get<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', key)?.value;
export const setSetting = (key: string, value: string) =>
  run('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
export const deleteSetting = (key: string) => run('DELETE FROM app_settings WHERE key = ?', key);

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export const bad = (message: string) => new HttpError(400, message);
