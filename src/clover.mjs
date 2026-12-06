export function createClient(config, request = fetch) {
  async function call(path, options) {
    const response = await request(config.api + path, {
      ...options, redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'ON2GO-Clover/1.0', ...options.headers }
    });
    if (!response.ok) {
      const error = new Error('Clover request failed: ' + response.status);
      error.recoveryAvailable = response.status === 401 && response.headers.get('x-clover-recovery-available') === 'true';
      throw error;
    }
    return response.json();
  }
  async function tokens(path, fields) {
    const result = await call('/oauth/v2/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: config.client, ...fields })
    });
    if (!result.access_token || !result.refresh_token || !Number.isFinite(result.access_token_expiration))
      throw new Error('Incomplete token response');
    return { access: result.access_token, refresh: result.refresh_token, expires: result.access_token_expiration };
  }
  const read = (id, path, access) => call('/v3/merchants/' + encodeURIComponent(id) + path,
    { headers: { Authorization: 'Bearer ' + access } });
  return {
    exchange: code => tokens('token', { client_secret: config.secret, code }),
    async refresh(refreshToken) {
      try {
        return await tokens('refresh', { refresh_token: refreshToken });
      } catch (error) {
        if (!error.recoveryAvailable) throw error;
        return tokens('recovery', { client_secret: config.secret, recovery_token: refreshToken });
      }
    },
    merchant: (id, token) => read(id, '', token),
    async menu(id, token, itemIds) {
      const approved = new Set(itemIds);
      const dishes = [];
      for (let offset = 0; approved.size; offset += 100) {
        const page = await read(id, '/items?limit=100&offset=' + offset, token);
        if (!Array.isArray(page.elements)) throw new Error('Invalid inventory');
        for (const item of page.elements) {
          if (!approved.delete(item.id)) continue;
          if (item.hidden || item.deleted || item.available !== true ||
              typeof item.name !== 'string' || !Number.isSafeInteger(item.price) || item.price < 0) continue;
          dishes.push({ id: item.id, name: item.name, priceCents: item.price });
        }
        if (page.elements.length < 100) break;
        if (offset >= 99900) throw new Error('Inventory pagination limit');
      }
      return dishes;
    }
  };
}
