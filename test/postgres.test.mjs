import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {openPostgres} from '../src/postgres.mjs';
test('PostgreSQL rollback, encrypted bytes, merchant isolation and one-time challenge', {skip:!process.env.DATABASE_URL},async()=>{
const s=await openPostgres(process.env.DATABASE_URL,randomBytes(32));
try{
const id='123456789ABCD',blob=s.seal(id,{access:'fixture'});
assert.throws(()=>s.unseal('XXXXXXXXXXXXX',blob));
await assert.rejects(s.transaction(async c=>{await c.query('INSERT INTO installs(id,tokens,revision,connected) VALUES($1,$2,1,1)',[id,blob]);throw Error('rollback');}));
assert.equal((await s.query('SELECT * FROM installs WHERE id=$1',[id])).rowCount,0);
await s.query('INSERT INTO installs(id,tokens,revision,connected) VALUES($1,$2,1,1)',[id,blob]);
assert.deepEqual((await s.query('SELECT tokens FROM installs WHERE id=$1',[id])).rows[0].tokens,blob);
await s.query('INSERT INTO challenges VALUES($1,$2)',['fixture',Date.now()+60000]);
const second=await openPostgres(process.env.DATABASE_URL,randomBytes(32));
 try {
 const results=await Promise.all([s,second].map(instance=>instance.query('DELETE FROM challenges WHERE state=$1 RETURNING state',['fixture'])));
assert.equal(results.reduce((n,r)=>n+r.rowCount,0),1);
 }finally{await second.close();}
 await s.query('DELETE FROM installs WHERE id=$1',[id]);
}finally{await s.close();}
});

test('offline SQLite import preserves all four nonempty tables and encrypted bytes',async t=>{
 const {openStore}=await import('../src/store.mjs');
 const {mkdtempSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {execFileSync}=await import('node:child_process');
 const dir=mkdtempSync(join(tmpdir(),'clover-import-'));
 const key=randomBytes(32), path=join(dir,'source.sqlite'), id='ABCDEFGHIJKLM';
 const source=openStore(path,key);
 const blob=source.seal(id,{access:'fixture',refresh:'fixture-refresh'});
 source.db.prepare('INSERT INTO installs(id,tokens,revision,connected) VALUES(?,?,1,1)').run(id,blob);
 source.db.prepare('INSERT INTO removals VALUES (?,?)').run('XXXXXXXXXXXXX',2);
 source.db.prepare('INSERT INTO challenges VALUES (?,?)').run('import-fixture',Date.now()+60000);
 source.db.prepare('INSERT INTO setup VALUES (1,?)').run('fixture-code');
 source.db.close();
 const admin=await openPostgres(process.env.DATABASE_URL,key);
 const schema='import_'+randomBytes(8).toString('hex');
 await admin.query('CREATE SCHEMA '+schema);
 const url=new URL(process.env.DATABASE_URL);url.searchParams.set('options','-c search_path='+schema);
 const target=await openPostgres(url.href,key);
 try{
 const run=()=>execFileSync(process.execPath,['scripts/import-sqlite.mjs',path],{env:{...process.env,DATABASE_URL:url.href,CLOVER_TOKEN_KEY:key.toString('base64')}});
 run();
 for(const table of ['installs','removals','challenges','setup'])assert.equal(Number((await target.query('SELECT count(*) FROM '+table)).rows[0].count),1);
 assert.deepEqual((await target.query('SELECT tokens FROM installs')).rows[0].tokens,blob);
 assert.throws(run);
 }finally{await target.close();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.close();rmSync(dir,{recursive:true,force:true});}
});
