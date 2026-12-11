import { createServer } from 'node:http';
import { configuration } from './config.mjs';
import pg from 'pg';
import { postgresStore } from './postgres-store.mjs';
import { createClient } from './clover.mjs';
import { application } from './app.mjs';

process.umask(0o077);
const config = configuration(process.env);
const pool = new pg.Pool({ connectionString: config.databaseUrl, connectionTimeoutMillis: 5000 });
pool.on('error', () => console.error('PostgreSQL connection unavailable'));
const store = postgresStore(pool, config.key);
try { await store.health(); } catch { await store.close(); throw new Error('PostgreSQL schema unavailable'); }
const app = application(config, store, createClient(config));
const server = createServer({requestTimeout: 15000}, async (incoming, outgoing) => {
  outgoing.setHeader('x-content-type-options','nosniff');
  outgoing.setHeader('referrer-policy','no-referrer');
  outgoing.setHeader('cache-control','no-store');
  try {
    let bytes = 0;
    const chunks = [];
    for await (const chunk of incoming) {
      bytes += chunk.length;
      if (bytes > 256 * 1024) { outgoing.writeHead(413).end(); return; }
      chunks.push(chunk);
    }
    const method = incoming.method;
    const request = new Request(config.origin + incoming.url, {method,headers:incoming.headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks)});
    const response = await app.handle(request);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(503,{'content-type':'application/json'}).end('{"ok":false}');
  }
});
let work;
function refresh() {
  if (!work) work = app.tick().catch(() => console.error('Directory refresh unavailable')).finally(() => { work = undefined; });
}
const timer = setInterval(refresh, 15000);
server.listen(Number(process.env.PORT || 3000), '0.0.0.0', refresh);
function stop() {
  clearInterval(timer);
  server.close(async () => { await work; await store.close(); });
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
