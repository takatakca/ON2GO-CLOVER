import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Pool is injected so callers can configure TLS and connection lifecycle.
export function postgresStore(pool, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error('Expected a 32-byte encryption key');
  const seal = (id, tokens) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(id));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(tokens)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  };
  const unseal = (id, value) => {
    const blob = Buffer.from(value);
    const cipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
    cipher.setAAD(Buffer.from(id));
    cipher.setAuthTag(blob.subarray(12, 28));
    return JSON.parse(Buffer.concat([cipher.update(blob.subarray(28)), cipher.final()]));
  };
  async function transaction(fn) {
    const client = await pool.connect();
    let broken;
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch (rollbackError) { broken = rollbackError; }
      throw error;
    } finally { client.release(broken); }
  }
  const lock = client => client.query('SELECT pg_advisory_xact_lock(214202612)');
  return {
    seal, unseal, transaction,
    async health() {
      await pool.query('SELECT 1 FROM installs LIMIT 1');
      // Inspect the runtime schema without selecting data or requiring additional table grants.
      const { rows } = await pool.query(`
        SELECT NOT EXISTS (
          SELECT 1
          FROM (VALUES
            ('installs', 'id', 'pg_catalog.text'::regtype),
            ('installs', 'tokens', 'pg_catalog.bytea'::regtype),
            ('installs', 'revision', 'pg_catalog.int8'::regtype),
            ('installs', 'connected', 'pg_catalog.int8'::regtype),
            ('installs', 'snapshot', 'pg_catalog.text'::regtype),
            ('installs', 'synced', 'pg_catalog.int8'::regtype),
            ('removals', 'id', 'pg_catalog.text'::regtype),
            ('removals', 'removed', 'pg_catalog.int8'::regtype),
            ('challenges', 'state', 'pg_catalog.text'::regtype),
            ('challenges', 'expires', 'pg_catalog.int8'::regtype),
            ('setup', 'id', 'pg_catalog.int4'::regtype),
            ('setup', 'code', 'pg_catalog.text'::regtype)
          ) AS expected(table_name,column_name,column_type)
          WHERE NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_attribute AS actual
            WHERE actual.attrelid=pg_catalog.to_regclass(expected.table_name)
              AND actual.attname=expected.column_name
              AND actual.atttypid=expected.column_type
              AND actual.attnum>0 AND NOT actual.attisdropped
          )
        ) AS ready
      `);
      if (rows[0]?.ready !== true) throw new Error('PostgreSQL schema unavailable');
    },
    async installation(id) { return (await pool.query('SELECT * FROM installs WHERE id=$1',[id])).rows[0]; },
    // The row lock serializes refresh with rotation, reinstall and uninstall.
    // No Clover menu or profile I/O is performed while this lock is held.
    async withInstallationLock(id, fn) {
      return transaction(async c => {
        const row = (await c.query('SELECT * FROM installs WHERE id=$1 FOR UPDATE',[id])).rows[0];
        const rotate = async (previous, next) =>
          (await c.query('UPDATE installs SET tokens=$1 WHERE id=$2 AND tokens=$3',[next,id,previous])).rowCount === 1;
        return fn(row, rotate);
      });
    },
    async rotate(id, previous, next) {
      return (await pool.query('UPDATE installs SET tokens=$1 WHERE id=$2 AND tokens=$3',[next,id,previous])).rowCount === 1;
    },
    // A committed snapshot supersedes concurrent reads of this revision.
    async snapshot(id, revision, tokens, snapshot, now) {
      return (await pool.query('UPDATE installs SET snapshot=$1,synced=$2,revision=revision+1 WHERE id=$3 AND revision=$4 AND tokens=$5',[snapshot,now,id,revision,tokens])).rowCount === 1;
    },
    async due(before) { return (await pool.query('SELECT id FROM installs WHERE synced < $1 ORDER BY synced',[before])).rows; },
    async directory(after) { return (await pool.query('SELECT id,snapshot FROM installs WHERE snapshot IS NOT NULL AND synced>$1',[after])).rows; },
    async setup(code) { await pool.query('INSERT INTO setup(id,code) VALUES (1,$1) ON CONFLICT(id) DO UPDATE SET code=excluded.code',[code]); },
    async challenge(state, now, expires) {
      return transaction(async c => {
        await lock(c);
        await c.query('DELETE FROM challenges WHERE expires <= $1',[now]);
        const {rows} = await c.query('SELECT count(*) AS n FROM challenges');
        if (Number(rows[0].n) >= 10000) return false;
        await c.query('INSERT INTO challenges(state,expires) VALUES ($1,$2)',[state,expires]);
        return true;
      });
    },
    async consume(state, now) {
      return (await pool.query('DELETE FROM challenges WHERE state=$1 AND expires>$2',[state,now])).rowCount === 1;
    },
    async install(id, tokens, connected) {
      return transaction(async c => {
        await lock(c);
        if ((await c.query('SELECT id FROM removals WHERE id=$1 AND removed >= $2',[id,connected])).rowCount) return false;
        return (await c.query(`INSERT INTO installs(id,tokens,connected,revision) VALUES($1,$2,$3,1)
          ON CONFLICT(id) DO UPDATE SET tokens=excluded.tokens,connected=excluded.connected,
          revision=installs.revision+1,snapshot=NULL,synced=0 WHERE excluded.connected>=installs.connected`,[id,tokens,connected])).rowCount === 1;
      });
    },
    async webhook(groups) {
      return transaction(async c => {
        await lock(c);
        for (const [id, events] of groups) for (const event of events) {
          if (event.objectId.startsWith('A:') && event.type === 'DELETE') {
            await c.query('INSERT INTO removals(id,removed) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET removed=greatest(removals.removed,excluded.removed)',[id,event.ts]);
            await c.query('DELETE FROM installs WHERE id=$1 AND connected <= $2',[id,event.ts]);
          } else if (/^(I|M|A):/.test(event.objectId)) {
            await c.query('UPDATE installs SET revision=revision+1,snapshot=NULL,synced=0 WHERE id=$1',[id]);
          }
        }
      });
    },
    async close() { await pool.end(); }
  };
}
