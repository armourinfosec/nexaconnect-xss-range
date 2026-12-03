// SQLite access layer. The database is rebuilt from db/schema.sql and
// db/seed.sql whenever a lab is launched or reset, so every lab starts from
// the same known state.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config, ROOT_DIR } from '../config.js';
import { hashPassword } from '../lib/passwords.js';

const SCHEMA_PATH = path.join(ROOT_DIR, 'db', 'schema.sql');
const SEED_PATH = path.join(ROOT_DIR, 'db', 'seed.sql');
const DB_PATH = path.join(config.dataDir, 'nexaconnect.db');

let db = null;
const seededHashes = new Map(); // handle -> hash, computed once per process

function open() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const handle = new DatabaseSync(DB_PATH);
  handle.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000;');
  return handle;
}

export function getDb() {
  if (!db) db = open();
  return db;
}

/** Drop everything and rebuild the database from the init scripts. */
export function resetDatabase() {
  if (db) {
    db.close();
    db = null;
  }
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(DB_PATH + suffix, { force: true });
  }
  db = open();
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  db.exec(fs.readFileSync(SEED_PATH, 'utf8'));

  const users = db.prepare('SELECT id, handle FROM users').all();
  const update = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?');
  for (const u of users) {
    if (!seededHashes.has(u.handle)) seededHashes.set(u.handle, hashPassword(config.labPassword));
    update.run(seededHashes.get(u.handle), u.id);
  }
  // Every member has a personal API key (shown on the Developers page); a reset issues new ones.
  const insertKey = db.prepare('INSERT INTO api_keys (user_id, token) VALUES (?, ?)');
  for (const u of users) insertKey.run(u.id, newApiKey());
  return db;
}

export function newApiKey() {
  return 'nxk_' + crypto.randomBytes(18).toString('base64url');
}

// Small query helpers to keep route code readable.
export const q = {
  one: (sql, ...params) => getDb().prepare(sql).get(...params),
  all: (sql, ...params) => getDb().prepare(sql).all(...params),
  run: (sql, ...params) => getDb().prepare(sql).run(...params)
};
