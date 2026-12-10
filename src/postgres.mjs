import pg from 'pg';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
export async function openPostgres(url,key) {
 if(!url || key.length!==32) throw Error('DATABASE_URL and 32-byte key required');
 const pool=new pg.Pool({connectionString:url,max:5});
 const transaction=async (fn,{merchant=null}={})=>{
 const c=await pool.connect();
 try{await c.query('BEGIN');if(merchant===null) await c.query('SELECT pg_advisory_xact_lock(62410021)'); else await c.query('SELECT pg_advisory_xact_lock(62410022, hashtext($1))',[merchant]);const result=await fn(c);await c.query('COMMIT');return result;}
 catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 };
 try{await transaction(c=>c.query(`CREATE TABLE IF NOT EXISTS installs(id text PRIMARY KEY,tokens bytea NOT NULL,revision integer NOT NULL,connected bigint NOT NULL,snapshot text,synced bigint NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS removals(id text PRIMARY KEY,removed bigint NOT NULL);
 CREATE TABLE IF NOT EXISTS challenges(state text PRIMARY KEY,expires bigint NOT NULL);
 CREATE TABLE IF NOT EXISTS setup(id integer PRIMARY KEY CHECK(id=1),code text NOT NULL);`));}catch(e){await pool.end();throw e;}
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

 return {pool,transaction,query:(sql,args=[])=>pool.query(sql,args),seal,unseal,close:()=>pool.end()};
}
