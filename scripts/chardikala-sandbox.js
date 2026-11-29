import { randomUUID, timingSafeEqual } from 'node:crypto';

const lifetime = 5 * 60 * 1000;
const retention = 24 * 60 * 60 * 1000;
const capacity = 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const outcomes = new Set(['success', 'failure', 'cancelled']);
const apiKey = process.env.SNAPUPI_SANDBOX_KEY;
const sessions = new Map();
let enabled = false;

function isAuthorized(req) {
  if (!apiKey || apiKey.length < 32 || !req.headers.authorization) return false;
  const supplied = Buffer.from(req.headers.authorization);
  const expected = Buffer.from('Bearer ' + apiKey);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function body(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 512) throw new Error('Request too large');
  }
  return JSON.parse(raw);
}

function snapshot(session) {
  const { id, amountPaise, status, expiresAt } = session;
  return {
    id, amountPaise, status, expiresAt,
    currency: 'INR', mode: 'simulation', livePayments: false, settled: false, orderCreated: false,
  };
}

export async function handleChardikalaSandbox(req, res, url, json) {
  if (!isAuthorized(req)) return json(res, 401, { error: 'Unauthorized' });
  const now = Date.now();
  for (const [key, session] of sessions) {
    if (session.expiresAt + retention <= now) sessions.delete(key);
    else if (session.status === 'pending' && session.expiresAt <= now) session.status = 'expired';
  }
  const { pathname } = url;
  if (pathname === '/sandbox/api/settings') {
    if (req.method === 'POST') {
      const data = await body(req).catch(() => null);
      if (typeof data?.enabled !== 'boolean') return json(res, 400, { error: 'Invalid setting' });
      enabled = data.enabled;
    } else if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
    return json(res, 200, { enabled, mode: 'simulation', livePayments: false });
  }
  if (pathname === '/sandbox/api/sessions' && req.method === 'GET') {
    return json(res, 200, [...sessions.values()].slice(-25).reverse().map(snapshot));
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
  const data = await body(req).catch(() => null);
  if (typeof data?.key !== 'string' || !uuid.test(data.key)) {
    return json(res, 400, { error: 'Invalid sandbox reference' });
  }
  const session = sessions.get(data.key);
  if (session?.status === 'pending' && session.expiresAt <= Date.now()) session.status = 'expired';
  if (pathname === '/sandbox/api/start') {
    if (!enabled) return json(res, 403, { error: 'Sandbox disabled' });
    const { amountPaise } = data;
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 100 || amountPaise > 100000000) {
      return json(res, 400, { error: 'Invalid sandbox amount' });
    }
    if (session) {
      if (session.amountPaise !== amountPaise) return json(res, 409, { error: 'Sandbox amount changed' });
      return json(res, 200, snapshot(session));
    }
    if (sessions.size >= capacity) return json(res, 503, { error: 'Sandbox capacity reached' });
    const created = { id: randomUUID(), amountPaise, status: 'pending', expiresAt: Date.now() + lifetime };
    sessions.set(data.key, created);
    return json(res, 201, snapshot(created));
  }
  if (pathname !== '/sandbox/api/status') return json(res, 404, { error: 'Not found' });
  if (!session) return json(res, 404, { error: 'Sandbox test not found' });
  if (data.outcome !== undefined) {
    if (!outcomes.has(data.outcome)) return json(res, 400, { error: 'Invalid simulated outcome' });
    if (session.status === 'pending') {
      if (!enabled && data.outcome !== 'cancelled') {
        return json(res, 403, { error: 'Sandbox disabled' });
      }
      session.status = data.outcome;
    }
  }
  return json(res, 200, snapshot(session));
}
