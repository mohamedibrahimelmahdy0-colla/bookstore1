/**
 * Database adapter.
 *  - If TURSO_DATABASE_URL is set  -> cloud SQLite (Turso), data is permanent.
 *  - Otherwise                      -> local file with Node's built-in SQLite.
 * Both expose the same async API: all / get / run / batch / exec.
 */
'use strict';
const path = require('node:path');
const fs = require('node:fs');

const norm = (args) => args.map(a => (a === undefined ? null : a));

async function openDb() {
  const url = process.env.TURSO_DATABASE_URL;
  return url ? openTurso(url, process.env.TURSO_AUTH_TOKEN) : openLocal();
}

function openTurso(url, authToken) {
  const { createClient } = require('@libsql/client');   // installed by `npm install`
  const client = createClient({ url, authToken });
  const toObjects = (rs) => rs.rows.map(r => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])));
  return {
    kind: 'turso',
    async all(sql, args = []) { return toObjects(await client.execute({ sql, args: norm(args) })); },
    async get(sql, args = []) { return (await this.all(sql, args))[0]; },
    async run(sql, args = []) { await client.execute({ sql, args: norm(args) }); },
    // all statements succeed together or none do
    async batch(stmts) { await client.batch(stmts.map(([sql, args = []]) => ({ sql, args: norm(args) })), 'write'); },
    async exec(script) { await client.executeMultiple(script); },
    close() { client.close(); }
  };
}

function openLocal() {
  const { DatabaseSync } = require('node:sqlite');      // Node 22.13+
  const dir = process.env.DATA_DIR || path.join(__dirname, 'data');
  fs.mkdirSync(dir, { recursive: true });
  const sqlite = new DatabaseSync(path.join(dir, 'bookstore.db'));
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  return {
    kind: 'local',
    async all(sql, args = []) { return sqlite.prepare(sql).all(...norm(args)); },
    async get(sql, args = []) { return sqlite.prepare(sql).get(...norm(args)); },
    async run(sql, args = []) { sqlite.prepare(sql).run(...norm(args)); },
    async batch(stmts) {
      sqlite.exec('BEGIN');
      try {
        for (const [sql, args = []] of stmts) sqlite.prepare(sql).run(...norm(args));
        sqlite.exec('COMMIT');
      } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
    },
    async exec(script) { sqlite.exec(script); },
    close() { sqlite.close(); }
  };
}

module.exports = { openDb };
