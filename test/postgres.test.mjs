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

test('PostgreSQL health requires all connector tables and columns', pgOnly, async t => {
 const fixture=await concurrentFixture(t);
 await fixture.a.health();
 await fixture.p.query('ALTER TABLE setup RENAME TO setup_pending');
 await assert.rejects(fixture.a.health(), /PostgreSQL schema unavailable/);
 await fixture.p.query('ALTER TABLE setup_pending RENAME TO setup');
 await fixture.a.health();
 await fixture.p.query('ALTER TABLE removals DROP COLUMN removed');
 await assert.rejects(fixture.a.health(), /PostgreSQL schema unavailable/);
});

test('PostgreSQL health rejects drifted runtime column types', pgOnly, async t => {
 const {a, p}=await concurrentFixture(t);
 await a.health();
 await p.query('ALTER TABLE installs ALTER COLUMN revision TYPE INTEGER');
 await assert.rejects(a.health(), /PostgreSQL schema unavailable/);
 await p.query('ALTER TABLE installs ALTER COLUMN revision TYPE BIGINT');
 await a.health();
 await p.query('ALTER TABLE installs ALTER COLUMN snapshot TYPE JSONB USING snapshot::jsonb');
 await assert.rejects(a.health(), /PostgreSQL schema unavailable/);
});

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
test('a completed snapshot supersedes another refresh of the same revision', pgOnly, async t => {
 const f=await concurrentFixture(t);
 await f.seed(f.id,f.valid(f.id));
 const g=gateFixture();
 const stale=f.application(f.config,f.a,{...f.client,menu:async()=>{
  g.enter();
  await g.gate;
  return [{id:'public',name:'Older menu',priceCents:100}];
 }}).tick();
 let first;
 try{
  await bounded(g.entered);
  await bounded(f.application(f.config,f.b,f.client).tick());
  first=await f.b.installation(f.id);
  assert.equal(JSON.parse(first.snapshot).dishes[0].name,'Fresh');
 }finally{g.release();await bounded(stale);}
 const saved=await f.a.installation(f.id);
 assert.equal(saved.snapshot,first.snapshot);
 assert.equal(saved.synced,first.synced);
 assert.equal(String(saved.revision),'2');

 // Make the completed snapshot due again without changing its revision.
 await f.p.query('UPDATE installs SET synced=1 WHERE id=$1',[f.id]);
 const next={...f.client,menu:async()=>[{id:'public',name:'Next menu',priceCents:300}]};
 await bounded(f.application(f.config,f.b,next).tick());
 const refreshed=await f.a.installation(f.id);
 assert.equal(JSON.parse(refreshed.snapshot).dishes[0].name,'Next menu');
 assert.equal(String(refreshed.revision),'3');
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

test('pg_dump and pg_restore preserve four fingerprints and AES-GCM decryptability', {skip:!process.env.TEST_DATABASE_URL,timeout:120000}, async t=>{
 const {default:pg}=await import('pg');
 const {execFileSync}=await import('node:child_process');
 const {createHash}=await import('node:crypto');
 const {fingerprint,tables}=await import('../scripts/sqlite-dry-run.mjs');
 const url=new URL(process.env.TEST_DATABASE_URL);
 assert.ok(['postgres:','postgresql:'].includes(url.protocol));
 assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
 assert.equal(url.port,'5432');assert.equal(url.pathname,'/connector_test');
 assert.equal(url.username,'connector_test');assert.equal(url.password,'fixture_only');
 assert.equal(url.search,'');assert.equal(url.hash,'');
 const suffix=randomUUID().replaceAll('-','');
 const source='fixture_src_'+suffix,target='fixture_dst_'+suffix;
 const admin=new pg.Pool({connectionString:url.href});
 let src,dst,sourceCreated=false,targetCreated=false;
 const connection=name=>{const u=new URL(url);u.pathname='/'+name;return u.href;};
 const cliEnv={PATH:process.env.PATH,LANG:'C',PGHOST:url.hostname,PGPORT:url.port,PGUSER:url.username,PGPASSWORD:url.password,PGCONNECT_TIMEOUT:'5'};
 const runLocal=(cmd,args,input)=>execFileSync(cmd,args,{env:cliEnv,input,timeout:30000,maxBuffer:16*1024*1024,stdio:['pipe','pipe','pipe']});
 const major=v=>Number(v.match(/(?:PostgreSQL\)?\s+)?(\d+)\./)?.[1]);
 try{
  const serverVersion=(await admin.query('SHOW server_version')).rows[0].server_version;
  const serverMajor=major(serverVersion);
  assert.ok(Number.isInteger(serverMajor)&&serverMajor>=16);
  let run=runLocal,clientSource='host';
  // The hosted runner can have a newer pg_restore that emits unsupported SETs.
  // Use only the already-provisioned, disposable CI PostgreSQL service when necessary.
  const versions=runner=>['pg_dump','pg_restore'].map(cmd=>runner(cmd,['--version']).toString('utf8').trim());
  let hostVersions=[];
  try {hostVersions=versions(runLocal);} catch(e){if(e.code!=='ENOENT')throw e;}
  if(hostVersions.length!==2||hostVersions.some(v=>major(v)!==serverMajor)){
   assert.equal(process.env.GITHUB_ACTIONS,'true','Install matching PostgreSQL client binaries for local fixtures');
   assert.equal(serverMajor,16,'Expected existing PostgreSQL 16 CI service');
   const docker=(args,input)=>execFileSync('docker',args,{input,timeout:30000,maxBuffer:16*1024*1024,stdio:['pipe','pipe','pipe']});
   const ids=docker(['ps','--filter','ancestor=postgres:16','--filter','publish=5432','--format','{{.ID}}']).toString().trim().split(/\s+/).filter(Boolean);
   assert.equal(ids.length,1,'Expected exactly one existing disposable PostgreSQL service');
   assert.match(ids[0],/^[a-f0-9]{12,64}$/);
   const service=JSON.parse(docker(['inspect',ids[0]]).toString())[0];
   assert.equal(service.Config.Image,'postgres:16');
   assert.ok(service.State.Running);
   assert.ok(['POSTGRES_USER=connector_test','POSTGRES_PASSWORD=fixture_only','POSTGRES_DB=connector_test','GITHUB_ACTIONS=true'].every(v=>service.Config.Env.includes(v)));
   assert.ok(service.NetworkSettings.Ports['5432/tcp'].some(p=>p.HostPort==='5432'));
   run=(cmd,args,input)=>{
    assert.ok(['pg_dump','pg_restore'].includes(cmd));
    return docker(['exec','-i','-e','PGHOST=127.0.0.1','-e','PGPORT=5432','-e','PGUSER=connector_test','-e','PGPASSWORD=fixture_only','-e','PGCONNECT_TIMEOUT=5',ids[0],cmd,...args],input);
   };
   clientSource='existing-ci-postgres-service';
  }
  const [dumpVersion,restoreVersion]=versions(run);
  assert.equal(major(dumpVersion),serverMajor);
  assert.equal(major(restoreVersion),serverMajor);
  await admin.query('CREATE DATABASE '+source);sourceCreated=true;
  await admin.query('CREATE DATABASE '+target);targetCreated=true;
  src=new pg.Pool({connectionString:connection(source)});dst=new pg.Pool({connectionString:connection(target)});
  await src.query(await readFile(new URL('../migrations/001_connector.sql',import.meta.url),'utf8'));
  const key=randomBytes(32),id='ABCDEFGHIJKLM',tokens={access:'fixture',refresh:'fixture-refresh',expires:2000000000};
  const codec=postgresStore(src,key),blob=codec.seal(id,tokens);
  await src.query('INSERT INTO installs(id,tokens,revision,connected,snapshot,synced) VALUES($1,$2,$3,$4,$5,$6)',[id,blob,'9007199254740993','1700000000000','{"version":2}','1700000000001']);
  await src.query('INSERT INTO removals VALUES($1,$2)',['NOPQRSTUVWXYZ','1700000000002']);
  await src.query('INSERT INTO challenges VALUES($1,$2)',['fixture-state','1700000000003']);
  await src.query('INSERT INTO setup VALUES(1,$1)',['fixture-code']);
  const report=async pool=>{const out={};for(const [table,columns] of Object.entries(tables))out[table]=fingerprint(table,(await pool.query('SELECT '+columns.join(',')+' FROM '+table)).rows);return out;};
  const before=await report(src);
  assert.deepEqual(Object.values(before).map(x=>x.count),[1,1,1,1]);
  const archiveBytes=run('pg_dump',['--format=custom','--no-owner','--no-acl','--dbname='+source]);
  assert.ok(archiveBytes.length>0);assert.equal(archiveBytes.subarray(0,5).toString(),'PGDMP');
  run('pg_restore',['--exit-on-error','--single-transaction','--no-owner','--no-acl','--dbname='+target],archiveBytes);
  const after=await report(dst);
  assert.deepEqual(after,before);
  assert.ok(compareReports(before,after).every(x=>x.match));
  const restored=(await dst.query('SELECT tokens,revision FROM installs WHERE id=$1',[id])).rows[0];
  assert.deepEqual(restored.tokens,blob);assert.equal(restored.revision,'9007199254740993');
  assert.deepEqual(postgresStore(dst,key).unseal(id,restored.tokens),tokens);
  assert.throws(()=>postgresStore(dst,randomBytes(32)).unseal(id,restored.tokens));
  const indexes=async pool=>(await pool.query("SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY indexname")).rows;
  assert.deepEqual(await indexes(dst),await indexes(src));
  t.diagnostic(JSON.stringify({serverVersion,dumpVersion,restoreVersion,clientSource,archiveSha256:createHash('sha256').update(archiveBytes).digest('hex'),before,after,decryptability:'PASS',indexes:'PASS'}));
 }finally{
  try{if(src)await src.end();if(dst)await dst.end();}
  finally{try{if(targetCreated)await admin.query('DROP DATABASE '+target);if(sourceCreated)await admin.query('DROP DATABASE '+source);}finally{await admin.end();}}
 }
});
