import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { postgresStore } from '../src/postgres-store.mjs';
import { openStore } from '../src/store.mjs';
import { compareReports } from '../scripts/sqlite-dry-run.mjs';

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

test('guarded import preserves all four tables and rolls back on mismatch', {skip:!process.env.TEST_DATABASE_URL}, async()=>{
 const {default:pg}=await import('pg');
 const {mkdtempSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const {readSnapshot,importSnapshot}=await import('../scripts/import-sqlite.mjs');
 const key=randomBytes(32),dir=mkdtempSync(join(tmpdir(),'on2go-import-'));
 const path=join(dir,'fixture.sqlite'),id='ABCDEFGHIJKLM';
 const schema='fixture_'+randomUUID().replaceAll('-','');
 const admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
 let pool,db;
 try {
  db=openStore(path,key);
  const blob=db.seal(id,{access:'fixture',refresh:'fixture',expires:123});
  db.db.prepare('INSERT INTO installs(id,tokens,revision,connected,snapshot,synced) VALUES(?,?,?,?,?,?)').run(id,blob,1,10,'{"version":2}',20);
  db.db.prepare('INSERT INTO removals VALUES(?,?)').run('NOPQRSTUVWXYZ',30);
  db.db.prepare('INSERT INTO challenges VALUES(?,?)').run('fixture-state',40);
  db.db.prepare('INSERT INTO setup VALUES(1,?)').run('fixture-code');
  db.db.close();db=null;
  const snapshot=readSnapshot(path,key);
  assert.throws(()=>readSnapshot(path,randomBytes(32)));
  assert.deepEqual(Object.values(snapshot.report).map(x=>x.count),[1,1,1,1]);
  await admin.query('CREATE SCHEMA '+schema);
  pool=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,options:'-c search_path='+schema});
  await pool.query(await readFile(new URL('../migrations/001_connector.sql',import.meta.url),'utf8'));
  assert.equal((await importSnapshot(pool,snapshot,key)).target,null);
  assert.equal((await pool.query('SELECT count(*) AS n FROM installs')).rows[0].n,'0');
  const corrupted=structuredClone(snapshot);corrupted.rows.setup[0].code='changed';
  await assert.rejects(importSnapshot(pool,corrupted,key,{apply:true}),/Source fingerprint mismatch/);
  await pool.query("CREATE FUNCTION mutate_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.code := 'changed'; RETURN NEW; END $$");
  await pool.query('CREATE TRIGGER mutate_fixture BEFORE INSERT ON setup FOR EACH ROW EXECUTE FUNCTION mutate_fixture()');
  await assert.rejects(importSnapshot(pool,snapshot,key,{apply:true}),/Target fingerprint mismatch/);
  for(const table of ['installs','removals','challenges','setup'])assert.equal((await pool.query('SELECT count(*) AS n FROM '+table)).rows[0].n,'0');
  await pool.query('DROP TRIGGER mutate_fixture ON setup');
  const result=await importSnapshot(pool,snapshot,key,{apply:true});
  assert.ok(compareReports(snapshot.report,result.target).every(x=>x.match));
  assert.deepEqual((await pool.query('SELECT tokens FROM installs')).rows[0].tokens,blob);
  await assert.rejects(importSnapshot(pool,snapshot,key,{apply:true}),/Target must be empty/);
 } finally {
  if(db)db.db.close();if(pool)await pool.end();
  await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();rmSync(dir,{recursive:true,force:true});
 }
});

async function concurrentFixture(t) {
 const {default:pg}=await import('pg');
 const {application}=await import('../src/app.mjs');
 const schema='fixture_'+randomUUID().replaceAll('-','');
 const admin=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
 const key=randomBytes(32);
 const pools=[];
 t.after(async()=>{
  try{await Promise.all(pools.map(p=>p.end()));}
  finally{try{await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await admin.end();}}
 });
 await admin.query('CREATE SCHEMA '+schema);
 const connect=()=>{const p=new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,options:'-c search_path='+schema});pools.push(p);return p;};
 const p=connect(),q=connect();
 await p.query(await readFile(new URL('../migrations/001_connector.sql',import.meta.url),'utf8'));
 const a=postgresStore(p,key),b=postgresStore(q,key);
 const id='ABCDEFGHIJKLM',other='NOPQRSTUVWXYZ';
 const listing={brand:'Fixture',kitchen:'Fixture',hours:'12-20',orderUrl:'https://example.invalid/order',items:['public']};
 const config={listings:{[id]:[listing]},origin:'https://example.invalid'};
 let refreshes=0;
 const client={refresh:async()=>{refreshes++;return {access:'fresh',refresh:'next',expires:Math.floor(Date.now()/1000)+3600};},
  merchant:async merchant=>({id:merchant,name:'Fixture'}),menu:async()=>[{id:'public',name:'Fresh',priceCents:100}]};
 const expired=merchant=>a.seal(merchant,{access:'expired',refresh:'old',expires:1});
 const valid=merchant=>a.seal(merchant,{access:'valid',refresh:'valid',expires:Math.floor(Date.now()/1000)+3600});
 const seed=async(merchant=id,tokens=expired(merchant))=>{assert.equal(await a.install(merchant,tokens,100),true);};
 return {a,b,id,other,listing,config,client,seed,expired,valid,p,q,application,refreshes:()=>refreshes};
}
function gateFixture(){
 let release,enter;
 const gate=new Promise(r=>{release=r;});
 const entered=new Promise(r=>{enter=r;});
 return {gate,entered,release,enter};
}
async function bounded(promise,ms=5000){
 let timer;
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Fixture deadline exceeded')),ms);})]);}
 finally{clearTimeout(timer);}
}
const pgOnly={skip:!process.env.TEST_DATABASE_URL,timeout:30000};

test('two connector instances refresh an expired merchant token only once',pgOnly,async t=>{
 const f=await concurrentFixture(t);await f.seed();
 const g=gateFixture();
 const client={...f.client,refresh:async token=>{g.enter();await g.gate;return f.client.refresh(token);}};
 const first=f.application(f.config,f.a,client).tick();
 let second;
 try{await bounded(g.entered);second=f.application(f.config,f.b,client).tick();g.release();await bounded(Promise.all([first,second]));
 assert.equal(f.refreshes(),1);assert.equal(f.a.unseal(f.id,(await f.b.installation(f.id)).tokens).refresh,'next');}
 finally{g.release();await Promise.allSettled([first,second]);}
});
test('rotated token survives menu failure and retry from another instance',pgOnly,async t=>{
 const f=await concurrentFixture(t);await f.seed();
 await f.application(f.config,f.a,{...f.client,menu:async()=>{throw Error('fixture menu failure');}}).tick();
 const row=await f.b.installation(f.id);
 assert.equal(f.b.unseal(f.id,row.tokens).refresh,'next');assert.equal(row.snapshot,null);
 await f.application(f.config,f.b,f.client).tick();
 assert.equal(f.refreshes(),1);assert.ok((await f.a.installation(f.id)).snapshot);
});
test('a blocked refresh for merchant A does not block merchant B on another instance',pgOnly,async t=>{
 const f=await concurrentFixture(t);await f.seed();await f.seed(f.other);
 const g=gateFixture();
 const work=f.application(f.config,f.a,{...f.client,refresh:async token=>{g.enter();await g.gate;return f.client.refresh(token);}}).tick();
 let otherWork;
 try{await bounded(g.entered);
 otherWork=f.application({...f.config,listings:{[f.other]:[f.listing]}},f.b,f.client).tick();
 await bounded(otherWork);
 assert.equal(f.b.unseal(f.other,(await f.b.installation(f.other)).tokens).refresh,'next');
 assert.equal(f.b.unseal(f.id,(await f.b.installation(f.id)).tokens).refresh,'old');}
 finally{g.release();await Promise.allSettled([work,otherWork]);}
});
test('uninstall during in-flight inventory cannot resurrect a removed merchant',pgOnly,async t=>{
 const f=await concurrentFixture(t);await f.seed(f.id,f.valid(f.id));const g=gateFixture();
 const work=f.application(f.config,f.b,{...f.client,menu:async()=>{g.enter();await g.gate;return [];}}).tick();
 try{await bounded(g.entered);await bounded(f.a.webhook([[f.id,[{objectId:'A:fixture',type:'DELETE',ts:200}]]]));}
 finally{g.release();await work;}
 assert.equal(await f.b.installation(f.id),undefined);assert.deepEqual(await f.b.directory(0),[]);
});
test('reconnect during in-flight inventory prevents stale snapshot overwrite',pgOnly,async t=>{
 const f=await concurrentFixture(t);await f.seed(f.id,f.valid(f.id));const g=gateFixture();
 const work=f.application(f.config,f.b,{...f.client,menu:async()=>{g.enter();await g.gate;return [{id:'public',name:'STALE',priceCents:1}];}}).tick();
 try{await bounded(g.entered);assert.equal(await bounded(f.a.install(f.id,f.valid(f.id),200)),true);}
 finally{g.release();await work;}
 const row=await f.b.installation(f.id);assert.equal(String(row.revision),'2');assert.equal(row.snapshot,null);
 await f.application(f.config,f.a,f.client).tick();
 assert.equal(JSON.parse((await f.b.installation(f.id)).snapshot).dishes[0].name,'Fresh');
});
test('uninstall waits for in-flight token rotation and removes rotated credentials',pgOnly,async t=>{
 const f=await concurrentFixture(t);await f.seed();const g=gateFixture();
 const work=f.application(f.config,f.b,{...f.client,refresh:async token=>{g.enter();await g.gate;return f.client.refresh(token);}}).tick();
 let removal;
 try{await bounded(g.entered);
 removal=f.a.webhook([[f.id,[{objectId:'A:fixture',type:'DELETE',ts:200}]]]);
 // Wait for PostgreSQL to report the DELETE actually blocked on the refresh transaction.
 await bounded((async()=>{for(let i=0;i<150;i++){
  const r=await f.q.query("SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'DELETE FROM installs WHERE id=%'");
  if(r.rowCount)return;
  await new Promise(r=>setTimeout(r,20));
 }throw Error('DELETE did not reach a lock wait');})());
 g.release();await bounded(Promise.all([work,removal]));
 assert.equal(await f.b.installation(f.id),undefined);}
 finally{g.release();await Promise.allSettled([work,removal]);}
});
