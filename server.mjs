// LedgerLens — a settlement explorer for x402 payments on FurlPay sandbox rails.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.FURLPAY_API_URL || 'https://furlpay.com';
const KEY = process.env.FURLPAY_API_KEY;
const PORT = Number(process.env.PORT || 8799);
const PAYEE = process.env.PAYEE || '0x58413C1546d3dac727B8f8BFE4B7BB260ae7aB65';

export async function furlpay(pathname, { method = 'GET', body, idempotencyKey } = {}) {
  const headers = { Authorization: `Bearer ${KEY}`, 'FurlPay-Version': '2026-11' };
  if (body) headers['content-type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const res = await fetch(`${BASE}${pathname}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`${pathname} ${res.status} ${json.error?.code || ''}`);
    err.status = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

/** Merge settlements and events into one chronological feed with running totals. */
export function buildFeed({ settlements = [], events = [] }) {
  const items = settlements.map((s) => ({
    kind: 'settlement',
    at: s.updatedAt || s.createdAt,
    id: s.id,
    label: `${s.status} · ${s.sourceAmount} ${s.currency || 'USDC'}`,
    amount: Number(s.sourceAmount || 0),
    fee: Number(s.platformFee || 0),
    status: s.status,
    chain: s.destinationChain,
    ref: s.txReference || null,
  }));
  for (const e of events) {
    items.push({
      kind: 'event',
      at: e.createdAt || e.at || null,
      id: e.id,
      label: e.type,
      amount: null,
      fee: null,
      status: null,
      chain: null,
      ref: null,
    });
  }
  items.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  const settled = settlements.filter((s) => s.status === 'settled');
  const totals = {
    settlements: settlements.length,
    settled: settled.length,
    grossUsdc: Number(settled.reduce((n, s) => n + Number(s.sourceAmount || 0), 0).toFixed(6)),
    feesUsdc: Number(settled.reduce((n, s) => n + Number(s.platformFee || 0), 0).toFixed(6)),
    events: events.length,
  };
  return { generatedAt: new Date().toISOString(), totals, items };
}

export async function snapshot() {
  const [sRes, eRes] = await Promise.all([
    furlpay('/api/sandbox/settlements'),
    furlpay('/api/sandbox/events?limit=100'),
  ]);
  return buildFeed({ settlements: sRes.data || [], events: eRes.data || [] });
}

/** Create one simulated payment so the feed has something live to show. */
export async function churn(amount = '1.00') {
  const customer = (await furlpay('/api/sandbox/customers', {
    method: 'POST',
    body: { type: 'business', legalName: 'LedgerLens watcher', email: 'watcher@example.com', country: 'KR' },
  })).customer;
  await furlpay(`/api/sandbox/customers/${customer.id}/simulate-kyb`, { method: 'POST', body: { status: 'approved' } }).catch(() => {});
  const quote = (await furlpay('/api/sandbox/quotes', {
    method: 'POST',
    body: { sourceAmount: amount, sourceAsset: 'USDC', destinationAsset: 'USDC', sourceChain: 'arbitrum', destinationChain: 'arbitrum', platformFeeBps: 25 },
  })).quote;
  const settlement = (await furlpay('/api/sandbox/settlements', {
    method: 'POST',
    idempotencyKey: crypto.randomUUID(),
    body: { quoteId: String(quote.id), customerId: String(customer.id), destinationAddress: PAYEE },
  })).settlement;
  const settled = (await furlpay(`/api/sandbox/settlements/${settlement.id}/simulate-deposit`, { method: 'POST', body: { pendingApproval: false } })).settlement;
  return settled;
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (code, obj, headers = {}) => {
      const body = JSON.stringify(obj);
      res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...headers });
      res.end(body);
    };
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(import.meta.dirname, 'public', 'index.html')));
    }
    if (url.pathname === '/lens.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      return res.end(fs.readFileSync(path.join(import.meta.dirname, 'public', 'lens.js')));
    }
    if (url.pathname === '/api/feed') {
      try { return send(200, await snapshot()); }
      catch (err) { return send(502, { error: 'furlpay_unreachable', detail: err.payload?.error?.code || err.message }); }
    }
    if (url.pathname === '/api/simulate' && req.method === 'POST') {
      try {
        const s = await churn(String(url.searchParams.get('amount') || '1.00'));
        return send(200, { settlement: { id: s.id, status: s.status, amount: s.sourceAmount, fee: s.platformFee, ref: s.txReference } });
      } catch (err) {
        return send(502, { error: 'simulate_failed', detail: err.payload?.error?.code || err.message });
      }
    }
    return send(404, { error: 'not_found' });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(PORT, () => console.log(`LedgerLens on http://127.0.0.1:${PORT}`));
}
