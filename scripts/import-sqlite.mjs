import {DatabaseSync} from 'node:sqlite';
import {openPostgres} from '../src/postgres.mjs';
if(!process.argv[2])throw Error('Offline SQLite backup required');
const db=new DatabaseSync(process.argv[2],{readOnly:true});
const s=await openPostgres(process.env.DATABASE_URL,Buffer.from(process.env.CLOVER_TOKEN_KEY||'','base64'));
try{await s.transaction(async c=>{
for(const [table,cols] of Object.entries({installs:['id','tokens','revision','connected','snapshot','synced'],removals:['id','removed'],challenges:['state','expires'],setup:['id','code']})){
if(Number((await c.query('SELECT count(*) FROM '+table)).rows[0].count))throw Error('Target must be empty');
for(const row of db.prepare('SELECT * FROM '+table).all()){
if(table==='installs')s.unseal(row.id,row.tokens);
await c.query('INSERT INTO '+table+' ('+cols.join(',')+') VALUES ('+cols.map((_,i)=>'$'+(i+1)).join(',')+')',cols.map(k=>k==='tokens'?Buffer.from(row[k]):row[k]));
}
}
});}finally{db.close();await s.close();}
