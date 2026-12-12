import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openStore } from '../src/store.mjs';
import { inspectSQLite, fingerprint, compareReports, tables } from '../scripts/sqlite-dry-run.mjs';

test('fictional four-table SQLite snapshot fingerprints and byte-identical backup restore',()=>{
 const dir=mkdtempSync(join(tmpdir(),'on2go-fixture-'));
 const source=join(dir,'source.sqlite'),backup=join(dir,'backup.sqlite');
 const store=openStore(source,randomBytes(32));
 try {
  const blob=store.seal('fictional-merchant',{access_token:'fictional-token'});
  store.db.prepare('INSERT INTO installs(id,tokens,revision,connected,snapshot,synced) VALUES(?,?,?,?,?,?)').run('fictional-merchant',blob,1,100,null,0);
  store.db.prepare('INSERT INTO removals(id,removed) VALUES(?,?)').run('fictional-removed',200);
  store.db.prepare('INSERT INTO challenges(state,expires) VALUES(?,?)').run('fictional-state',300);
  store.db.prepare('INSERT INTO setup(id,code) VALUES(?,?)').run(1,'fictional-setup');
  const sourceReport=inspectSQLite(source);
  assert.deepEqual(Object.keys(sourceReport),Object.keys(tables));
  assert.deepEqual(Object.values(sourceReport).map(x=>x.count),[1,1,1,1]);
  store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  copyFileSync(source,backup);
  const restored=inspectSQLite(backup);
  assert.deepEqual(compareReports(sourceReport,restored),Object.keys(tables).map(table=>({table,match:true})));
  const restoredDb=openStore(backup,Buffer.alloc(32));
  try {
   const bytes=restoredDb.db.prepare('SELECT tokens FROM installs WHERE id=?').get('fictional-merchant').tokens;
   assert.deepEqual(Buffer.from(bytes),Buffer.from(blob));
   assert.deepEqual(store.unseal('fictional-merchant',bytes),{access_token:'fictional-token'});
  } finally {restoredDb.db.close();}
  const altered=Buffer.from(blob);altered[28]^=1;
  assert.notEqual(fingerprint('installs',[{id:'fictional-merchant',tokens:altered,revision:1n,connected:100n,snapshot:null,synced:0n}]).sha256,sourceReport.installs.sha256);
 } finally {store.db.close();rmSync(dir,{recursive:true,force:true});}
});
