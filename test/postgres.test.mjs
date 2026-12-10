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
