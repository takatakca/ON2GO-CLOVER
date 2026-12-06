import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';

const cookie = '__Host-on2go_state';
const hash = value => createHash('sha256').update(value).digest();
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && timingSafeEqual(hash(a), hash(b));
const merchantId = value => typeof value === 'string' && /^[A-Z0-9]{13}$/.test(value);
const json = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } });
const redirect = (location, state, age) => new Response(null, { status: 303,
  headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
    'set-cookie': cookie + '=' + state + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + age } });

export function application(config, store, clover) {
  const { db, seal, unseal } = store;
  const busy = new Set();
  const brands = id => Object.hasOwn(config.listings, id) ? config.listings[id] : [];

  async function sync(id) {
    if (busy.has(id) || !brands(id).length) return;
    busy.add(id);
    try {
      const row = db.prepare('SELECT * FROM installs WHERE id=?').get(id);
      if (!row) return;
      let tokens = unseal(id, row.tokens);
      let encrypted = row.tokens;
      if (tokens.expires * 1000 <= Date.now() + 60000) {
        tokens = await clover.refresh(tokens.refresh);
        const next = seal(id, tokens);
        if (!db.prepare('UPDATE installs SET tokens=? WHERE id=? AND tokens=?').run(next,id,encrypted).changes) return;
        encrypted = next;
      }
      const profile = await clover.merchant(id, tokens.access);
      if (profile.id !== id || typeof profile.name !== 'string') throw new Error('Unexpected merchant profile');
      const itemIds = brands(id).flatMap(brand => brand.items);
      const dishes = await clover.menu(id, tokens.access, itemIds);
      const snapshot = JSON.stringify({ version: 2, name: profile.name, dishes });
      db.prepare('UPDATE installs SET snapshot=?, synced=? WHERE id=? AND revision=? AND tokens=?')
        .run(snapshot, Date.now(), id, row.revision, encrypted);
    } finally { busy.delete(id); }
  }

  async function tick() {
    const rows = db.prepare('SELECT id FROM installs WHERE synced < ? ORDER BY synced').all(Date.now() - 300000);
    for (const {id} of rows) {
      try { await sync(id); } catch { console.error('Clover directory refresh pending'); }
    }
  }

  async function webhook(req) {
    let body;
    try { body = await req.json(); } catch { return json({ok:false},400); }
    if (config.setup && typeof body?.verificationCode === 'string' && Object.keys(body).length === 1 &&
        /^[A-Za-z0-9-]{1,128}$/.test(body.verificationCode)) {
      db.prepare('INSERT OR REPLACE INTO setup VALUES (1, ?)').run(body.verificationCode);
      return json({ok:true});
    }
    if (!config.auth || !same(req.headers.get('x-clover-auth'),config.auth)) return json({ok:false},401);
    if (body?.appId !== config.client || !body.merchants || typeof body.merchants !== 'object' ||
        Array.isArray(body.merchants)) return json({ok:false},400);
    const groups = Object.entries(body.merchants);
    for (const [id, events] of groups) {
      if (!merchantId(id) || !Array.isArray(events) || events.some(e => !e ||
          typeof e.objectId !== 'string' || !['CREATE','UPDATE','DELETE'].includes(e.type) ||
          !Number.isSafeInteger(e.ts) || e.ts <= 0)) return json({ok:false},400);
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const [id, events] of groups) {
        for (const event of events) {
          if (event.objectId.startsWith('A:') && event.type === 'DELETE') {
            db.prepare('INSERT INTO removals VALUES (?,?) ON CONFLICT(id) DO UPDATE SET removed=max(removed,excluded.removed)').run(id,event.ts);
            db.prepare('DELETE FROM installs WHERE id=? AND connected<=?').run(id,event.ts);
          } else if (/^(I|M|A):/.test(event.objectId))
            db.prepare('UPDATE installs SET revision=revision+1,snapshot=NULL,synced=0 WHERE id=?').run(id);
        }
      }
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return json({ok:true});
  }

  async function handle(req) {
    const url = new URL(req.url);
    const path = url.pathname;
    if (path === '/api/clover/webhooks') return req.method === 'POST' ? webhook(req) : json({ok:false},405);
    if (req.method !== 'GET') return json({ok:false},405);
    if (path === '/api/health') {
      db.prepare('SELECT 1 FROM installs LIMIT 1').get();
      return json({ ok:true, application:'ON2GO-CLOVER', release:config.release });
    }
    if (path === '/api/clover/connect/start') {
      const state = randomBytes(32).toString('base64url');
      db.prepare('DELETE FROM challenges WHERE expires<=?').run(Date.now());
      if (db.prepare('SELECT count(*) AS n FROM challenges').get().n >= 10000) return json({ok:false},429);
      db.prepare('INSERT INTO challenges VALUES (?,?)').run(hash(state).toString('hex'),Date.now()+600000);
      const dest = new URL(config.authorize);
      dest.search = new URLSearchParams({client_id:config.client, response_type:'code', state,
        redirect_uri:config.origin + '/api/clover/connect/callback'}).toString();
      return redirect(dest.href,state,600);
    }
    if (path === '/api/clover/connect/callback') {
      const {searchParams:p} = url;
      const state = p.get('state');
      const saved = (req.headers.get('cookie') || '').split(/;\s*/).find(x => x.startsWith(cookie+'='))?.slice(cookie.length+1);
      const id = p.get('merchant_id');
      if (!same(state,saved) || !p.get('code') || !merchantId(id) ||
          !db.prepare('DELETE FROM challenges WHERE state=? AND expires>?').run(hash(state).toString('hex'),Date.now()).changes)
        return json({ok:false,error:'Autorisation invalide ou expirée.'},400);
      const connected = Date.now();
      const tokens = await clover.exchange(p.get('code'));
      const profile = await clover.merchant(id,tokens.access);
      if (profile.id !== id) return json({ok:false},403);
      if (db.prepare('SELECT id FROM removals WHERE id=? AND removed>=?').get(id,connected)) return json({ok:false},409);
      db.prepare(`INSERT INTO installs(id,tokens,connected,revision) VALUES(?,?,?,1)
        ON CONFLICT(id) DO UPDATE SET tokens=excluded.tokens, connected=excluded.connected,
        revision=revision+1,snapshot=NULL,synced=0 WHERE excluded.connected>=connected`).run(id,seal(id,tokens),connected);
      return redirect('/connected','','0');
    }
    if (path === '/api/public/directory') {
      const restaurants = [];
      const normalize = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
      const query = normalize((url.searchParams.get('q') || '').trim());
      for (const row of db.prepare('SELECT id,snapshot FROM installs WHERE snapshot IS NOT NULL AND synced>?').all(Date.now()-600000)) {
        const snapshot = JSON.parse(row.snapshot);
        if (snapshot.version !== 2) continue;
        for (const entry of brands(row.id)) {
          const searchable = [snapshot.name, entry.brand, entry.kitchen].map(normalize);
          if (query && !searchable.some(value => value.includes(query))) continue;
          const allowed = new Set(entry.items);
          const dishes = snapshot.dishes.filter(dish => allowed.has(dish.id))
            .map(({name,priceCents}) => ({name,priceCents}));
          restaurants.push({name:snapshot.name, brand:entry.brand, kitchen:entry.kitchen, hours:entry.hours,
            orderUrl:entry.orderUrl, dishes});
        }
      }
      const response = json({restaurants});
      response.headers.set('vary','Origin');
      const origin = req.headers.get('origin');
      if (origin === 'https://on2go.ca' || origin === 'https://www.on2go.ca')
        response.headers.set('access-control-allow-origin', origin);
      return response;
    }
    if (path === '/' || path === '/connected') {
      const content = path === '/' ? '<a href="/api/clover/connect/start">Relier mon établissement Clover</a>' :
        '<p>Autorisation terminée. Vous pouvez fermer cette page.</p>';
      return new Response('<!doctype html><html lang="fr-CA"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ON2GO · Clover</title><main><h1>ON2GO · Clover</h1>'+content+'<p><a href="https://on2go.ca/">Consulter l’annuaire ON2GO</a></p></main></html>',
        {headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}});
    }
    return json({ok:false},404);
  }
  return { handle, tick };
}
