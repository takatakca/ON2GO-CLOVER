import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
export const tables = Object.freeze({
 installs: ['id','tokens','revision','connected','snapshot','synced'],
 removals: ['id','removed'],
 challenges: ['state','expires'],
 setup: ['id','code']
});
const integers=new Set(['revision','connected','synced','removed','expires']);
export function fingerprint(table, rows) {
 const columns=tables[table];
 if(!columns)throw new Error('Unknown table');
 const hash=createHash('sha256');
 const canonical=rows.map(row=>JSON.stringify(columns.map(c=>{
   const v=row[c];
   if(v===null)return ['null'];
   if(c==='tokens'){
     if(!(v instanceof Uint8Array))throw new Error('Expected encrypted bytes');
     return ['bytes',Buffer.from(v).toString('hex')];
   }
   if(integers.has(c)||(table==='setup'&&c==='id')){
     if(typeof v==='number'&&!Number.isSafeInteger(v))throw new Error('Unsafe integer');
     return ['integer',BigInt(v).toString()];
   }
   if(typeof v==='string')return ['text',v];
   throw new Error('Unexpected column type');
 }))).sort();
 for(const row of canonical)hash.update(row+'\n');
 return {count:rows.length,sha256:hash.digest('hex')};
}
export function inspectSQLite(path) {
 const db=new DatabaseSync(path,{readOnly:true});
 try {
  db.exec('PRAGMA query_only=ON; BEGIN');
  const report={};
  for(const [table,columns] of Object.entries(tables)){
   const stmt=db.prepare('SELECT '+columns.join(',')+' FROM '+table);
   stmt.setReadBigInts(true);
   report[table]=fingerprint(table,stmt.all());
  }
  db.exec('COMMIT');
  return report;
 } finally {db.close();}
}
export function compareReports(source,target){
 return Object.keys(tables).map(table=>({table,match:!!source[table]&&!!target[table]&&source[table].count===target[table].count&&source[table].sha256===target[table].sha256}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==3)throw new Error('Usage: node scripts/sqlite-dry-run.mjs <snapshot>');
 console.log(JSON.stringify(inspectSQLite(process.argv[2]),null,2));
}
