import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { postgresStore } from '../src/postgres-store.mjs';
import { openStore } from '../src/store.mjs';

test('SQLite encrypted envelope remains compatible with PostgreSQL adapter', () => {
  const key = randomBytes(32);
  const legacy = openStore(':memory:',key);
  try {
    const store = postgresStore({},key);
    const fixture = {access:'fixture',refresh:'fixture',expires:123};
    const blob = legacy.seal('fixture-a',fixture);
    assert.deepEqual(store.unseal('fixture-a',blob),fixture);
    assert.deepEqual(legacy.unseal('fixture-a',store.seal('fixture-a',fixture)),fixture);
    assert.throws(()=>store.unseal('fixture-b',blob));
    const altered = Buffer.from(blob); altered[28] ^= 1;
    assert.throws(()=>store.unseal('fixture-a',altered));
  } finally { legacy.db.close(); }
});

test('PostgreSQL transactions, CAS, replay and persistence', {skip:!process.env.TEST_DATABASE_URL}, async () => {
  const {default:pg} = await import('pg');
  const schema = 'fixture_'+randomUUID().replaceAll('-','');
  const url = process.env.TEST_DATABASE_URL;
  const admin = new pg.Pool({connectionString:url});
  const key = randomBytes(32);
  let store;
  const connect = () => new pg.Pool({connectionString:url,options:'-c search_path='+schema});
  try {
    await admin.query('CREATE SCHEMA '+schema);
    const pool = connect();
    store = postgresStore(pool,key);
    await pool.query(await readFile(new URL('../migrations/001_connector.sql',import.meta.url),'utf8'));
    const id = 'FIXTURE000001';
    const blob = store.seal(id,{access:'fixture'});
    assert.equal(await store.install(id,blob,100),true);
    assert.deepEqual((await store.installation(id)).tokens,blob);
    await store.challenge('fixture-state',100,200);
    const consumed = await Promise.all(Array.from({length:8},()=>store.consume('fixture-state',101)));
    assert.equal(consumed.filter(Boolean).length,1);
    const next = store.seal(id,{access:'next'});
    const rotated = await Promise.all(Array.from({length:8},()=>store.rotate(id,blob,next)));
    assert.equal(rotated.filter(Boolean).length,1);
    await assert.rejects(store.transaction(async c=>{
      await c.query('UPDATE installs SET synced=$1 WHERE id=$2',[999,id]);
      throw new Error('fixture rollback');
    }));
    assert.equal(Number((await store.installation(id)).synced),0);
    await assert.rejects(store.webhook([[id,[{objectId:'A:x',type:'DELETE',ts:200}]],[null,[{objectId:'A:x',type:'DELETE',ts:200}]]]));
    assert.ok(await store.installation(id));
    await store.close(); store = postgresStore(connect(),key);
    assert.deepEqual((await store.installation(id)).tokens,next);
    assert.deepEqual(store.unseal(id,next),{access:'next'});
    await store.webhook([[id,[{objectId:'A:x',type:'DELETE',ts:200}]]]);
    assert.equal(await store.installation(id),undefined);
    assert.equal(await store.install(id,blob,199),false);
    assert.equal(await store.install(id,blob,201),true);
  } finally {
    if(store) await store.close();
    await admin.end();
  }
});

test('SQLite import fixture round-trips through disposable PostgreSQL', {skip:!process.env.TEST_DATABASE_URL}, async()=>{
 const {mkdtempSync,copyFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const {openStore}=await import('../src/store.mjs');
 const {readSnapshot,importSnapshot}=await import('../scripts/import-sqlite.mjs');
 const admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
 const key=randomBytes(32),dir=mkdtempSync(join(tmpdir(),'on2go-fixture-'));
 const source=join(dir,'source.sqlite'),backup=join(dir,'backup.sqlite');
 const schema='fixture_'+randomUUID().replaceAll('-','');
 let pool;
 try{
  const db=openStore(source,key),id='ABCDEFGHIJKLM',blob=db.seal(id,{access:'fixture'});
  db.db.prepare('INSERT INTO installs(id,tokens,revision,connected) VALUES(?,?,1,1)').run(id,blob);
  db.db.prepare('INSERT INTO removals VALUES(?,?)').run('NOPQRSTUVWXYZ',2);
  db.db.prepare('INSERT INTO challenges VALUES(?,?)').run('fixture-state',3);
  db.db.prepare('INSERT INTO setup VALUES(1,?)').run('fixture-code');
  db.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.db.close();copyFileSync(source,backup);
  const snapshot=readSnapshot(source,key);
  await admin.query('CREATE SCHEMA '+schema);
  const url=new URL(process.env.TEST_DATABASE_URL);url.searchParams.set('options','-c search_path='+schema);
  pool=new pg.Pool({connectionString:url.href});
  await pool.query(await readFile(new URL('../migrations/001_connector.sql',import.meta.url),'utf8'));
  const result=await importSnapshot(pool,snapshot,key,{apply:true});
  assert.ok(compareReports(snapshot.report,result.target).every(x=>x.match));
  await assert.rejects(importSnapshot(pool,snapshot,key,{apply:true}),/Target must be empty/);
  const restored=readSnapshot(backup,key);
  assert.ok(compareReports(snapshot.report,restored.report).every(x=>x.match));
 }finally{
  if(pool)await pool.end();await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();rmSync(dir,{recursive:true,force:true});
 }
});
