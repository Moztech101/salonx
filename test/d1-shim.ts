// A stand-in for Cloudflare D1 built on Node's own SQLite, for fast local tests.
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { D1, D1Result, D1Statement, Env } from '../src/worker/env';

export class Shim implements D1 {
  raw = new DatabaseSync(':memory:');
  queries = 0;
  constructor(...files: string[]) { for (const f of files) this.raw.exec(readFileSync(f, 'utf8')); }
  prepare(sql: string): Stmt { return new Stmt(this, sql, []); }
  async batch(statements: D1Statement[]): Promise<D1Result[]> {
    this.raw.exec('BEGIN');
    try {
      const out = (statements as Stmt[]).map((s) => s.execute());
      this.raw.exec('COMMIT');
      return out;
    } catch (e) { this.raw.exec('ROLLBACK'); throw e; }
  }
}
class Stmt implements D1Statement {
  constructor(private db: Shim, private sql: string, private args: unknown[]) {}
  bind(...values: unknown[]) {
    if (values.some((v) => v === undefined)) throw new Error(`undefined bound in: ${this.sql}`); // D1 rejects this too
    return new Stmt(this.db, this.sql, values);
  }
  execute(): D1Result<any> {
    this.db.queries++;
    const s = this.db.raw.prepare(this.sql);
    if (s.columns().length) return { results: s.all(...(this.args as any[])).map((r) => ({ ...(r as object) })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(s.run(...(this.args as any[])).changes) } };
  }
  async first<T>() { return (this.execute().results[0] as T) ?? null; }
  async all<T>() { return this.execute() as D1Result<T>; }
  async run() { return this.execute(); }
}

const sqlFiles = (dir: string) => readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => `${dir}/${f}`);
export const mainDb = (...extra: string[]) => new Shim(...sqlFiles('migrations'), 'seed/seed.sql', ...extra);
export const searchDb = (...extra: string[]) => new Shim(...sqlFiles('search'), ...extra);

export function testEnv() {
  const files = new Map<string, Uint8Array>();
  const DB = mainDb(), SEARCH_DB = searchDb();
  const env: Env = {
    DB, SEARCH_DB, FIREBASE_PROJECT_ID: 'salonex-test', TURNSTILE_SECRET: 'test', RATE_SALT: 'salt',
    MEDIA: {
      put: async (k, v) => { files.set(k, v); },
      get: async (k) => (files.has(k) ? { body: files.get(k)! } : null),
      delete: async (k) => { files.delete(k); },
    },
    ASSETS: { fetch: async () => new Response('<html><head><title>SaloneX</title></head><body></body></html>') },
  };
  return { env, DB, SEARCH_DB, files };
}
