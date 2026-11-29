import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import test from 'node:test';

test('Chardikala sessions are authorized, idempotent and simulation-only', async (t) => {
  const token = randomUUID();
  process.env.SNAPUPI_SANDBOX_KEY = token;
  const { handleChardikalaSandbox } = await import('./chardikala-sandbox.js');
  const startTime = Date.now();
  const clock = t.mock.method(Date, 'now', () => startTime);
  async function request(path, data, authorized = true) {
    const req = Readable.from(data ? [JSON.stringify(data)] : []);
    req.method = data ? 'POST' : 'GET';
    req.headers = authorized ? { authorization: 'Bearer ' + token } : {};
    return handleChardikalaSandbox(req, {}, new URL('/sandbox/api/' + path, 'http://localhost'),
      (_res, code, value) => ({ code, value }));
  }

  const key = randomUUID();
  const bag = { key, amountPaise: 245900 };
  assert.equal((await request('settings', undefined, false)).code, 401);
  assert.equal((await request('settings', { enabled: true }, false)).code, 401);
  assert.equal((await request('start', bag)).code, 403);
  assert.equal((await request('settings', { enabled: true })).value.enabled, true);
  const [a, b] = await Promise.all([request('start', bag), request('start', bag)]);
  assert.deepEqual(a.value, b.value);
  assert.deepEqual([a.code, b.code].sort(), [200, 201]);
  assert.equal(a.value.status, 'pending');
  assert.equal(a.value.amountPaise, bag.amountPaise);
  assert.equal((await request('start', { ...bag, amountPaise: 100 })).code, 409);
  assert.equal((await request('status', { key: randomUUID() })).code, 404);
  const success = (await request('status', { key, outcome: 'success' })).value;
  assert.equal(success.status, 'success');
  assert.equal(success.livePayments, false);
  assert.equal(success.settled, false);
  assert.equal(success.orderCreated, false);
  assert.deepEqual((await request('status', { key, outcome: 'failure' })).value, success);

  for (const outcome of ['failure', 'cancelled']) {
    const next = { ...bag, key: randomUUID() };
    await request('start', next);
    assert.equal((await request('status', { key: next.key, outcome })).value.status, outcome);
  }

  const pending = { ...bag, key: randomUUID() };
  await request('start', pending);
  clock.mock.mockImplementation(() => startTime + 5 * 60 * 1000);
  assert.equal((await request('status', { key: pending.key, outcome: 'success' })).value.status, 'expired');
  assert.equal((await request('sessions')).value.length, 4);
});
