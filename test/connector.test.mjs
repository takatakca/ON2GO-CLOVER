import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configuration } from '../src/config.mjs';
import { openPostgres } from '../src/postgres.mjs';
import pg from 'pg';
import { createClient } from '../src/clover.mjs';
import { application } from '../src/app.mjs';

const id = '123456789ABCD', appId='N4NYCJCZ17FF4';
const listing = {brand:'Restaurant', kitchen:'NDG', hours:'12–20', orderUrl:'https://example.invalid/order',
  items:['public','unavailable','hidden']};
async function fixture(t, overrides = {}) {
  const env = {APP_BASE_URL:'https://example.invalid', CLOVER_APP_ID:appId, CLOVER_CLIENT_SECRET:'fixture',
    CLOVER_WEBHOOK_AUTH:'fixture-auth',CLOVER_TOKEN_KEY:randomBytes(32).toString('base64'),
    ON2GO_LISTINGS:JSON.stringify({[id]:listing}), ...overrides};
  const config = configuration(env);
  const admin=new pg.Pool({connectionString:process.env.DATABASE_URL});
  const schema='test_'+randomBytes(12).toString('hex');
  await admin.query('CREATE SCHEMA '+schema);
  const path=new URL(process.env.DATABASE_URL);
  path.searchParams.set('options','-c search_path='+schema);
  const store=await openPostgres(path.href,config.key);
  t.after(async()=>{await store.close();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
  const calls = [];
  const client = createClient(config, async (url, options) => {
    const route = new URL(url);
    calls.push([route.pathname,options]);
    if (route.pathname.startsWith('/oauth/v2/')) return Response.json({
      access_token:'test-access', refresh_token:'test-refresh', access_token_expiration:Math.floor(Date.now()/1000)+3600
    });
    assert.equal(options.headers.Authorization,'Bearer test-access');
    if (route.pathname.endsWith('/items')) return Response.json({elements:[
      {id:'public',name:'Pizza',price:1000,available:true,sku:'internal'},
      {id:'hidden',name:'Hidden',price:1,available:true,hidden:true},
      {id:'unavailable',name:'Sold out',price:1,available:false},
      {id:'private',name:'Private',price:1,available:true}]});
    return Response.json({id,name:'Restaurant',owner:{email:'private@example.invalid'}});
  });
  const app = application(config,store,client);
  const get = (path,headers) => app.handle(new Request(config.origin+path,{headers}));
  const hook = (body,auth=config.auth) => app.handle(new Request(config.origin+'/api/clover/webhooks',{
    method:'POST',body:JSON.stringify(body),headers:{'x-clover-auth':auth}}));
  const batch = (events) => ({appId,merchants:{[id]:events}});
  const event = (objectId,type,ts=Date.now()) => ({objectId,type,ts});
  async function begin() {
    const start=await get('/api/clover/connect/start');
    const dest=new URL(start.headers.get('location'));
    const cookie=start.headers.get('set-cookie');
    const callback='/api/clover/connect/callback?'+new URLSearchParams({
      state:dest.searchParams.get('state'),code:'test-code',merchant_id:id});
    return {dest,cookie,callback};
  }
  async function connect() {
    const {cookie,callback}=await begin();
    return get(callback,{cookie:cookie.split(';')[0]});
  }
  return {app,config,store,client,path,get,hook,calls,batch,event,begin,connect};
}

test('production OAuth binds a browser, consumes state once and verifies the merchant before persistence',async t=>{
  const f=await fixture(t);
  const {dest,cookie,callback}=await f.begin();
  assert.equal(dest.origin,'https://www.clover.com');
  assert.equal(dest.searchParams.get('redirect_uri'),f.config.origin+'/api/clover/connect/callback');
  assert.match(cookie,/HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await f.get(callback)).status,400);
  assert.equal(f.calls.length,0);
  const headers={cookie:cookie.split(';')[0]};
  assert.equal((await f.get(callback,headers)).status,303);
  assert.equal((await f.get(callback,headers)).status,400);
  const row=(await f.store.query('SELECT * FROM installs')).rows[0];
  assert.ok(!Buffer.from(row.tokens).includes('test-access'));
  assert.equal(f.store.unseal(id,row.tokens).refresh,'test-refresh');
  assert.equal(f.calls[0][0],'/oauth/v2/token');
  assert.deepEqual(JSON.parse(f.calls[0][1].body),{client_id:appId,client_secret:'fixture', code:'test-code'});
});

test('empty, expired and mismatched merchant callbacks leave no connection',async t=>{
  const f=await fixture(t);
  assert.equal((await f.get('/api/clover/connect/callback')).status,400);
  const first=await f.begin();
  await f.store.query('UPDATE challenges SET expires=0');
  assert.equal((await f.get(first.callback,{cookie:first.cookie.split(';')[0]})).status,400);
  const second=await f.begin();
  assert.equal((await f.get(second.callback.replace(id,'XXXXXXXXXXXXX'),{cookie:second.cookie.split(';')[0]})).status,403);
  assert.equal(Number((await f.store.query('SELECT count(*) AS n FROM installs')).rows[0].n),0);
});

test('approved and available dishes only; delivery is durable; stale data and revoked approvals disappear',async t=>{
  const f=await fixture(t);
  await f.connect(); await f.app.tick();
  const directory=async()=>(await (await f.get('/api/public/directory')).json()).restaurants;
  assert.deepEqual(await directory(),[{name:'Restaurant',brand:listing.brand,kitchen:'NDG',hours:'12–20',
    orderUrl:listing.orderUrl,dishes:[{name:'Pizza',priceCents:1000}]}]);
  const restarted=await openPostgres(f.path.href,f.config.key);
  try {assert.equal(restarted.unseal(id,(await restarted.query('SELECT tokens FROM installs')).rows[0].tokens).access,'test-access');}
  finally {await restarted.close();}
  f.config.listings[id][0].items=[];
  assert.deepEqual((await directory())[0].dishes,[]);
  f.config.listings[id][0].items=listing.items;
  const batch=f.batch([f.event('I:public','UPDATE')]);
  assert.equal((await f.hook(batch)).status,200);
  assert.deepEqual(await directory(),[]);
  await f.hook(batch); await f.app.tick();
  assert.equal((await directory()).length,1);
  await f.store.query('UPDATE installs SET synced=1');
  assert.deepEqual(await directory(),[]);
});

test('authentication and full batch validation precede all changes; uninstall purges tokens and directory',async t=>{
  const f=await fixture(t); await f.connect(); await f.app.tick();
  const del=f.event('A:'+appId,'DELETE');
  assert.equal((await f.hook(f.batch([del]),'incorrect')).status,401);
  assert.equal((await f.hook({...f.batch([del]),appId:'OTHER'})).status,400);
  assert.equal((await f.hook(f.batch([del,null]))).status,400);
  const count=async()=>Number((await f.store.query('SELECT count(*) AS n FROM installs')).rows[0].n);
  assert.equal(await count(),1);
  await f.hook(f.batch([{...del,ts:1}]));
  assert.equal(await count(),1);
  await f.hook(f.batch([del])); await f.hook(f.batch([del]));
  assert.equal(await count(),0);
  await f.app.tick();
  assert.deepEqual(await (await f.get('/api/public/directory')).json(),{restaurants:[]});
});

test('expired access rotates the stored token before reading inventory',async t=>{
  const f=await fixture(t); await f.connect();
  await f.store.query('UPDATE installs SET tokens=$1',[f.store.seal(id,{access:'expired',refresh:'previous',expires:1})]);
  await f.app.tick();
  const call=f.calls.find(([path])=>path==='/oauth/v2/refresh');
  assert.deepEqual(JSON.parse(call[1].body),{client_id:appId,refresh_token:'previous'});
  assert.equal(f.store.unseal(id,(await f.store.query('SELECT tokens FROM installs')).rows[0].tokens).refresh,'test-refresh');
});

test('verification code is accepted only during explicit webhook setup',async t=>{
  const f=await fixture(t);
  assert.equal((await f.hook({verificationCode:'fixture-code'},'')).status,401);
  f.config.setup=true;
  assert.equal((await f.hook({verificationCode:'fixture-code'},'')).status,200);
  assert.equal((await f.store.query('SELECT code FROM setup')).rows[0].code,'fixture-code');
});

test('sandbox authorizes on sandbox only; missing secrets and unsafe ordering URLs fail at startup',async t=>{
  const f=await fixture(t,{CLOVER_API_BASE:'https://apisandbox.dev.clover.com'});
  assert.equal((await f.begin()).dest.origin,'https://sandbox.dev.clover.com');
  await assert.rejects(()=>fixture(t,{CLOVER_TOKEN_KEY:''}));
  await assert.rejects(()=>fixture(t,{ON2GO_LISTINGS:JSON.stringify({[id]:{...listing,orderUrl:'http://broken.invalid'}})}));
});

test('brands sharing one merchant expose only their approved dishes and can be found by kitchen or brand',async t=>{
  const second={...listing,brand:'Café', kitchen:'Saint-Léonard', items:[]};
  const f=await fixture(t,{ON2GO_LISTINGS:JSON.stringify({[id]:[listing,second]})});
  await f.connect(); await f.app.tick();
  for (const term of ['cafe','saint-leonard']) {
    const res=await f.get('/api/public/directory?q='+term,{origin:'https://on2go.ca'});
    assert.equal(res.headers.get('access-control-allow-origin'),'https://on2go.ca');
    const {restaurants}=await res.json();
    assert.equal(restaurants.length,1);
    assert.equal(restaurants[0].brand,'Café');
    assert.deepEqual(restaurants[0].dishes,[]);
  }
  const other=await f.get('/api/public/directory?q=NDG',{origin:'https://example.invalid'});
  assert.equal(other.headers.get('access-control-allow-origin'),null);
  assert.deepEqual((await other.json()).restaurants[0].dishes,[{name:'Pizza',priceCents:1000}]);
});

test('only a Clover recovery-available response can trigger confidential token recovery',async t=>{
  const {config}=await fixture(t);
  const paths=[];
  const client=createClient(config,async(url,options)=>{
    paths.push(new URL(url).pathname);
    if (paths.length===1) return new Response(null,{status:401,headers:{'x-clover-recovery-available':'true'}});
    assert.deepEqual(JSON.parse(options.body),{client_id:appId,client_secret:'fixture',recovery_token:'previous'});
    return Response.json({access_token:'recovered',refresh_token:'new-fixture',access_token_expiration:2000000000});
  });
  assert.equal((await client.refresh('previous')).access,'recovered');
  assert.deepEqual(paths,['/oauth/v2/refresh','/oauth/v2/recovery']);
  let count=0;
  const unavailable=createClient(config,async()=>{count++;return new Response(null,{status:503});});
  await assert.rejects(unavailable.refresh('previous'));
  assert.equal(count,1);
});

test('two connector instances refresh an expired merchant token only once',async t=>{
 const f=await fixture(t); await f.connect();
 await f.store.query('UPDATE installs SET tokens=$1',[f.store.seal(id,{access:'expired',refresh:'previous',expires:1})]);
 const second=await openPostgres(f.path.href,f.config.key);
 try{
 await Promise.all([f.app.tick(),application(f.config,second,f.client).tick()]);
 assert.equal(f.calls.filter(([path])=>path==='/oauth/v2/refresh').length,1);
 assert.equal(f.store.unseal(id,(await f.store.query('SELECT tokens FROM installs')).rows[0].tokens).refresh,'test-refresh');
 }finally{await second.close();}
});

test('rotated token survives menu failure and retry from another instance',async t=>{
 const f=await fixture(t); await f.connect();
 await f.store.query('UPDATE installs SET tokens=$1',[f.store.seal(id,{access:'expired',refresh:'previous',expires:1})]);
 const failing=application(f.config,f.store,{...f.client,menu:async()=>{throw Error('fixture menu failure');}});
 await failing.tick();
 const second=await openPostgres(f.path.href,f.config.key);
 try{
 const row=(await second.query('SELECT tokens,snapshot FROM installs WHERE id=$1',[id])).rows[0];
 assert.equal(second.unseal(id,row.tokens).refresh,'test-refresh');
 assert.equal(row.snapshot,null);
 await application(f.config,second,f.client).tick();
 assert.equal(f.calls.filter(([path])=>path==='/oauth/v2/refresh').length,1);
 assert.ok((await second.query('SELECT snapshot FROM installs WHERE id=$1',[id])).rows[0].snapshot);
 }finally{await second.close();}
});

test('a blocked refresh for merchant A does not block merchant B on another instance',async t=>{
 const other='ABCDEFGHIJKLM';
 const f=await fixture(t,{ON2GO_LISTINGS:JSON.stringify({[id]:listing,[other]:{...listing,brand:'Other'}})});
 const second=await openPostgres(f.path.href,f.config.key);
 let release,entered;
 const gate=new Promise(resolve=>{release=resolve;});
 const started=new Promise(resolve=>{entered=resolve;});
 const expired=merchant=>f.store.seal(merchant,{access:'expired',refresh:merchant,expires:1});
 await f.store.query('INSERT INTO installs(id,tokens,revision,connected,synced) VALUES($1,$2,1,1,0),($3,$4,1,1,$5)',[id,expired(id),other,expired(other),Date.now()]);
 const client={refresh:async token=>{if(token===id){entered();await gate;}return {access:'access-'+token,refresh:'new-'+token,expires:Math.floor(Date.now()/1000)+3600};},merchant:async merchant=>({id:merchant,name:merchant}),menu:async()=>[]};
 const a=application({...f.config,listings:{[id]:f.config.listings[id]}},f.store,client);
 const b=application({...f.config,listings:{[other]:f.config.listings[other]}},second,client);
 let work,timer;
 try{
 work=a.tick();await started;
 await second.query('UPDATE installs SET synced=0 WHERE id=$1',[other]);
 await Promise.race([b.tick(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('merchant B blocked by A')),2000);})]);
 const row=(await second.query('SELECT tokens FROM installs WHERE id=$1',[other])).rows[0];
 assert.equal(second.unseal(other,row.tokens).refresh,'new-'+other);
 assert.equal(f.store.unseal(id,(await f.store.query('SELECT tokens FROM installs WHERE id=$1',[id])).rows[0].tokens).refresh,id);
 }finally{clearTimeout(timer);release();await work;await second.close();}
});

test('uninstall during in-flight inventory cannot resurrect a removed merchant',async t=>{
 const f=await fixture(t);await f.connect();
 const second=await openPostgres(f.path.href,f.config.key);
 let release,entered;
 const gate=new Promise(r=>{release=r;});const started=new Promise(r=>{entered=r;});
 const worker=application(f.config,second,{...f.client,menu:async()=>{entered();await gate;return [];}});
 let work;
 try{
 work=worker.tick();await started;
 assert.equal((await f.hook(f.batch([f.event('A:'+appId,'DELETE',Date.now()+1)]))).status,200);
 release();await work;
 assert.equal((await second.query('SELECT id FROM installs WHERE id=$1',[id])).rowCount,0);
 assert.deepEqual(await (await f.get('/api/public/directory')).json(),{restaurants:[]});
 }finally{release();await work;await second.close();}
});
test('reconnect during in-flight inventory prevents stale snapshot overwrite',async t=>{
 const f=await fixture(t);await f.connect();
 const second=await openPostgres(f.path.href,f.config.key);
 let release,entered;
 const gate=new Promise(r=>{release=r;});const started=new Promise(r=>{entered=r;});
 const worker=application(f.config,second,{...f.client,menu:async()=>{entered();await gate;return [{id:'public',name:'STALE',priceCents:1}];}});
 let work;
 try{
 work=worker.tick();await started;
 assert.equal((await f.connect()).status,303);
 release();await work;
 const row=(await second.query('SELECT revision,snapshot FROM installs WHERE id=$1',[id])).rows[0];
 assert.equal(row.revision,2);assert.equal(row.snapshot,null);
 await f.app.tick();
 assert.equal((await (await f.get('/api/public/directory')).json()).restaurants[0].dishes[0].name,'Pizza');
 }finally{release();await work;await second.close();}
});
test('uninstall waits for in-flight token rotation and removes rotated credentials',async t=>{
 const f=await fixture(t);await f.connect();
 await f.store.query('UPDATE installs SET tokens=$1',[f.store.seal(id,{access:'expired',refresh:'previous',expires:1})]);
 const second=await openPostgres(f.path.href,f.config.key);
 let release,entered;
 const gate=new Promise(r=>{release=r;});const started=new Promise(r=>{entered=r;});
 const worker=application(f.config,second,{...f.client,refresh:async token=>{entered();await gate;return f.client.refresh(token);}});
 let work,removal;
 try{
 work=worker.tick();await started;
 removal=f.hook(f.batch([f.event('A:'+appId,'DELETE',Date.now()+1)]));
 release();assert.equal((await removal).status,200);await work;
 assert.equal((await second.query('SELECT id FROM installs WHERE id=$1',[id])).rowCount,0);
 }finally{release();await Promise.allSettled([work,removal]);await second.close();}
});
