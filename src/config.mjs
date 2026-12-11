export function configuration(env) {
  const origin = new URL(env.APP_BASE_URL);
  if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/') throw new Error('APP_BASE_URL must be an HTTPS origin');
  const api = env.CLOVER_API_BASE || 'https://api.clover.com';
  const authorize = new Map([
    ['https://api.clover.com', 'https://www.clover.com/oauth/v2/authorize'],
    ['https://apisandbox.dev.clover.com', 'https://sandbox.dev.clover.com/oauth/v2/authorize']
  ]).get(api);
  const key = Buffer.from(env.CLOVER_TOKEN_KEY || '', 'base64');
  const client = env.CLOVER_CLIENT_ID || env.CLOVER_APP_ID;
  if (!authorize || !client || (env.CLOVER_APP_ID && client !== env.CLOVER_APP_ID) ||
      !env.CLOVER_CLIENT_SECRET || (!env.CLOVER_WEBHOOK_AUTH && env.CLOVER_VERIFY_WEBHOOK !== 'true') || key.length !== 32)
    throw new Error('Incomplete Clover configuration');
  const listings = JSON.parse(env.ON2GO_LISTINGS || '{}');
  if (!listings || typeof listings !== 'object' || Array.isArray(listings)) throw new Error('Expected a merchant map');
  for (const [id, value] of Object.entries(listings)) {
    if (!/^[A-Z0-9]{13}$/.test(id)) throw new Error('Invalid merchant ID');
    const brands = Array.isArray(value) ? value : [value];
    for (const listing of brands) {
      if (!listing || !Array.isArray(listing.items) || !listing.items.every(x => typeof x === 'string') ||
          !['brand', 'kitchen', 'hours', 'orderUrl'].every(k => typeof listing[k] === 'string' && listing[k].trim()))
        throw new Error('Invalid approved listing');
      const order = new URL(listing.orderUrl);
      if (order.protocol !== 'https:' || order.username || order.password) throw new Error('Expected HTTPS ordering link');
    }
    listings[id] = brands;
  }
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl || !['postgres:', 'postgresql:'].includes(new URL(databaseUrl).protocol)) throw new Error('DATABASE_URL must identify PostgreSQL');
  return { databaseUrl, origin: origin.origin, client, api, authorize, secret: env.CLOVER_CLIENT_SECRET, key,
    auth: env.CLOVER_WEBHOOK_AUTH, listings, setup: env.CLOVER_VERIFY_WEBHOOK === 'true',
    path: env.ON2GO_DB_PATH || '/data/on2go.sqlite', release: env.SOURCE_COMMIT || 'unknown' };
}
