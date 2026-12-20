// Test-only bridge; production uses PostgreSQL exclusively.
export function sqliteTestContract(store) {
 const {db,seal,unseal}=store;
 const run=(sql,...args)=>db.prepare(sql).run(...args).changes;
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
 return {seal,unseal,
 health:()=>db.prepare('SELECT 1 FROM installs LIMIT 1').get(),
 installation:id=>db.prepare('SELECT * FROM installs WHERE id=?').get(id),
 // Single-process fixture only; cross-instance behavior is tested with real PostgreSQL.
 withInstallationLock:async(id,fn)=>fn(db.prepare('SELECT * FROM installs WHERE id=?').get(id),
   (old,next)=>!!run('UPDATE installs SET tokens=? WHERE id=? AND tokens=?',next,id,old)),
 rotate:(id,old,next)=>!!run('UPDATE installs SET tokens=? WHERE id=? AND tokens=?',next,id,old),
 snapshot:(id,rev,tokens,snapshot,now)=>!!run('UPDATE installs SET snapshot=?,synced=?,revision=revision+1 WHERE id=? AND revision=? AND tokens=?',snapshot,now,id,rev,tokens),
 due:before=>db.prepare('SELECT id FROM installs WHERE synced<? ORDER BY synced').all(before),
 directory:after=>db.prepare('SELECT id,snapshot FROM installs WHERE snapshot IS NOT NULL AND synced>?').all(after),
 setup:code=>run('INSERT OR REPLACE INTO setup VALUES(1,?)',code),
 challenge:(state,now,expires)=>tx(()=>{run('DELETE FROM challenges WHERE expires<=?',now);if(db.prepare('SELECT count(*) AS n FROM challenges').get().n>=10000)return false;run('INSERT INTO challenges VALUES(?,?)',state,expires);return true;}),
 consume:(state,now)=>!!run('DELETE FROM challenges WHERE state=? AND expires>?',state,now),
 install:(id,tokens,connected)=>tx(()=>{if(db.prepare('SELECT id FROM removals WHERE id=? AND removed>=?').get(id,connected))return false;return !!run('INSERT INTO installs(id,tokens,connected,revision) VALUES(?,?,?,1) ON CONFLICT(id) DO UPDATE SET tokens=excluded.tokens,connected=excluded.connected,revision=revision+1,snapshot=NULL,synced=0 WHERE excluded.connected>=connected',id,tokens,connected);}),
 webhook:groups=>tx(()=>{for(const [id,events] of groups)for(const e of events){if(e.objectId.startsWith('A:')&&e.type==='DELETE'){run('INSERT INTO removals VALUES(?,?) ON CONFLICT(id) DO UPDATE SET removed=max(removed,excluded.removed)',id,e.ts);run('DELETE FROM installs WHERE id=? AND connected<=?',id,e.ts);}else if(/^(I|M|A):/.test(e.objectId))run('UPDATE installs SET revision=revision+1,snapshot=NULL,synced=0 WHERE id=?',id);}})
 };
}
