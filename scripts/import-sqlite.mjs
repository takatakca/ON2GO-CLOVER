import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { postgresStore } from '../src/postgres-store.mjs';
import { fingerprint, compareReports, tables } from './sqlite-dry-run.mjs';

export function readSnapshot(path, key) {
 const db = new DatabaseSync(path,{readOnly:true});
 try {
  db.exec('PRAGMA query_only=ON; BEGIN');
  const rows = {};
  for (const [table,cols] of Object.entries(tables)) {
   const stmt=db.prepare('SELECT '+cols.join(',')+' FROM '+table);
   stmt.setReadBigInts(true);
   rows[table]=stmt.all();
  }
  const codec=postgresStore({},key);
  for(const row of rows.installs) codec.unseal(row.id,row.tokens);
  const report=Object.fromEntries(Object.keys(tables).map(t=>[t,fingerprint(t,rows[t])]));
  db.exec('COMMIT');
  return {rows,report};
 } finally {db.close();}
}
export async function importSnapshot(pool, snapshot, key, {apply=false}={}) {
 const store=postgresStore(pool,key);
 for(const row of snapshot.rows.installs) store.unseal(row.id,row.tokens);
 for(const table of Object.keys(tables)) {
  const actual=fingerprint(table,snapshot.rows[table]);
  if(actual.count!==snapshot.report[table]?.count||actual.sha256!==snapshot.report[table]?.sha256)throw Error('Source fingerprint mismatch');
 }
 if(!apply) return {source:snapshot.report,target:null};
 return store.transaction(async c=>{
  await c.query('LOCK TABLE installs, removals, challenges, setup IN ACCESS EXCLUSIVE MODE');
  for(const table of Object.keys(tables)) {
   if(BigInt((await c.query('SELECT count(*) AS n FROM '+table)).rows[0].n)!==0n)throw Error('Target must be empty: '+table);
  }
  for(const [table,cols] of Object.entries(tables)) {
   const sql='INSERT INTO '+table+' ('+cols.join(',')+') VALUES ('+cols.map((_,i)=>'$'+(i+1)).join(',')+')';
   for(const row of snapshot.rows[table]) await c.query(sql,cols.map(k=>k==='tokens'?Buffer.from(row[k]):typeof row[k]==='bigint'?row[k].toString():row[k]));
  }
  const target={};
  for(const [table,cols] of Object.entries(tables)) {
   const rows=(await c.query('SELECT '+cols.join(',')+' FROM '+table)).rows;
   if(table==='installs') for(const row of rows) store.unseal(row.id,row.tokens);
   target[table]=fingerprint(table,rows);
  }
  if(!compareReports(snapshot.report,target).every(r=>r.match))throw Error('Target fingerprint mismatch');
  return {source:snapshot.report,target};
 });
}
async function main(){
 const [mode,path,flag,...extra]=process.argv.slice(2);
 if(!path||extra.length||!(mode==='--dry-run'&&flag===undefined||mode==='--apply'&&flag==='--allow-target-write'))throw Error('Usage: --dry-run snapshot.sqlite OR --apply snapshot.sqlite --allow-target-write');
 const key=Buffer.from(process.env.CLOVER_TOKEN_KEY||'','base64');
 if(key.length!==32)throw Error('Invalid encryption key length');
 const snapshot=readSnapshot(path,key);
 if(mode==='--dry-run'){console.log(JSON.stringify({source:snapshot.report,target:null}));return;}
 const url=new URL(process.env.DATABASE_URL||'');
 if(!['postgres:','postgresql:'].includes(url.protocol))throw Error('PostgreSQL required');
 const {default:pg}=await import('pg');
 const pool=new pg.Pool({connectionString:url.href,connectionTimeoutMillis:5000});
 try{console.log(JSON.stringify(await importSnapshot(pool,snapshot,key,{apply:true})));}finally{await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Import failed; inspect privately.');process.exitCode=1;});
