import { DatabaseSync } from 'node:sqlite';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export function openStore(path, key) {
  if (key.length !== 32) throw new Error('Expected a 32-byte encryption key');
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS installs (
      id TEXT PRIMARY KEY, tokens BLOB NOT NULL, revision INTEGER NOT NULL,
      connected INTEGER NOT NULL, snapshot TEXT, synced INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS removals (id TEXT PRIMARY KEY, removed INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS challenges (state TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS setup (id INTEGER PRIMARY KEY CHECK(id=1), code TEXT NOT NULL);
  `);
  function seal(id, tokens) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(id));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(tokens)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  }
  function unseal(id, value) {
    const blob = Buffer.from(value);
    const cipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
    cipher.setAAD(Buffer.from(id));
    cipher.setAuthTag(blob.subarray(12, 28));
    return JSON.parse(Buffer.concat([cipher.update(blob.subarray(28)), cipher.final()]));
  }
  return { db, seal, unseal };
}
