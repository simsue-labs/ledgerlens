import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const settlements = [
  { id: 'ord_1', status: 'settled', sourceAmount: '1.00', platformFee: '0.0025', destinationChain: 'arbitrum', txReference: '0xsim_aaa', createdAt: '2026-12-10T10:00:00Z', updatedAt: '2026-12-10T10:00:02Z' },
  { id: 'ord_2', status: 'settled', sourceAmount: '2.50', platformFee: '0.0063', destinationChain: 'arbitrum', txReference: '0xsim_bbb', createdAt: '2026-12-10T10:05:00Z', updatedAt: '2026-12-10T10:05:01Z' },
  { id: 'ord_3', status: 'pending', sourceAmount: '3.00', platformFee: '0', destinationChain: 'arbitrum', txReference: null, createdAt: '2026-12-10T10:06:00Z', updatedAt: '2026-12-10T10:06:00Z' },
];
const events = [
  { id: 'evt_1', type: 'furlpay:sandbox:settlement.settled', createdAt: '2026-12-10T10:00:02Z' },
  { id: 'evt_2', type: 'furlpay:sandbox:entity.kyb', createdAt: '2026-12-10T10:04:00Z' },
];

const stub = http.createServer((req, res) => {
  const send = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.url.endsWith('/simulate-deposit')) return send({ settlement: { id: 'ord_new', status: 'settled', sourceAmount: '1.00', platformFee: '0.0025', txReference: '0xsim_new' } });
  if (req.url === '/api/sandbox/settlements' && req.method === 'POST') return send({ settlement: { id: 'ord_new', status: 'pending' } });
  if (req.url.startsWith('/api/sandbox/settlements')) return send({ data: settlements });
  if (req.url.startsWith('/api/sandbox/events')) return send({ data: events, nextCursor: 0, hasMore: false });
  if (req.url === '/api/sandbox/customers') return send({ customer: { id: 'ent_1' } });
  if (req.url.endsWith('/simulate-kyb')) return send({ customer: { id: 'ent_1', kybStatus: 'approved' } });
  if (req.url === '/api/sandbox/quotes') return send({ quote: { id: 'qut_1', sourceAmount: '1.00' } });
  if (req.url.endsWith('/simulate-deposit')) return send({ settlement: { id: 'ord_new', status: 'settled', sourceAmount: '1.00', platformFee: '0.0025', txReference: '0xsim_new' } });
  return send({});
});
await new Promise((r) => stub.listen(0, '127.0.0.1', r));
process.env.FURLPAY_API_URL = `http://127.0.0.1:${stub.address().port}`;
process.env.FURLPAY_API_KEY = 'fp_test_stub';

const { createServer, buildFeed, snapshot } = await import('../server.mjs');

test('feed merges settlements and events newest first', () => {
  const f = buildFeed({ settlements, events });
  assert.equal(f.items.length, 5);
  const stamps = f.items.map((i) => i.at);
  const sorted = [...stamps].sort((a, b) => String(b).localeCompare(String(a)));
  assert.deepEqual(stamps, sorted);
});

test('totals count only settled amounts and sum fees', () => {
  const f = buildFeed({ settlements, events });
  assert.equal(f.totals.settlements, 3);
  assert.equal(f.totals.settled, 2);
  assert.equal(f.totals.grossUsdc, 3.5);
  assert.equal(f.totals.feesUsdc, 0.0088);
  assert.equal(f.totals.events, 2);
});

test('settlement lines carry amount, chain and reference', () => {
  const f = buildFeed({ settlements, events });
  const line = f.items.find((i) => i.id === 'ord_1');
  assert.equal(line.kind, 'settlement');
  assert.equal(line.amount, 1);
  assert.equal(line.chain, 'arbitrum');
  assert.equal(line.ref, '0xsim_aaa');
});

test('snapshot pulls both endpoints', async () => {
  const snap = await snapshot();
  assert.equal(snap.totals.settlements, 3);
  assert.equal(snap.totals.events, 2);
  assert.ok(snap.generatedAt);
});

const app = createServer();
const base = await new Promise((r) => app.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${app.address().port}`)));

test('GET /api/feed serves the snapshot', async () => {
  const d = await (await fetch(`${base}/api/feed`)).json();
  assert.equal(d.totals.settled, 2);
});

test('POST /api/simulate returns a settled receipt', async () => {
  const d = await (await fetch(`${base}/api/simulate`, { method: 'POST' })).json();
  assert.ok(d.settlement, 'simulate returned ' + JSON.stringify(d));
  assert.equal(d.settlement.status, 'settled');
  assert.equal(d.settlement.ref, '0xsim_new');
});

after(() => { app.close(); stub.close(); });
