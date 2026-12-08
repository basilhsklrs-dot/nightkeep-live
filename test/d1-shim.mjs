// Ελάχιστη υλοποίηση του API της D1 πάνω στο node:sqlite για τα tests.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

class Stmt {
  constructor(db, sql, binds = []) { this.db = db; this.sql = sql; this.binds = binds; }
  bind(...b) { return new Stmt(this.db, this.sql, b); }
  _s() { return this.db.prepare(this.sql); }
  async all() { return { results: this._s().all(...this.binds) }; }
  async first() { return this._s().get(...this.binds) ?? null; }
  async run() { this._s().run(...this.binds); return { success: true }; }
}

export function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
  return {
    prepare: sql => new Stmt(db, sql),
    batch: async stmts => {
      db.exec('BEGIN');
      try { for (const s of stmts) s._s().run(...s.binds); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
      return [];
    },
  };
}
