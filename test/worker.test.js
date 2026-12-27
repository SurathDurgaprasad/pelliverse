// Tests for the PelliVerse Worker with fake Supabase, Razorpay, R2 and static assets.
// Run: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../worker/src/index.js';
import { hmacHex } from '../worker/src/crypto.js';

const SITE = 'https://pelliverse.in';

// --- fakes -------------------------------------------------------------
function fakeDb() {
  const tables = { orders: [], couples: [], rsvps: [] };
  let n = 0;
  const filterRows = (rows, params) => rows.filter(r => [...params].every(([k, v]) => {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) return true;
    const [op, val] = [v.slice(0, v.indexOf('.')), v.slice(v.indexOf('.') + 1)];
    return op === 'eq' ? String(r[k]) === val : op === 'neq' ? String(r[k]) !== val : true;
  }));
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ url: u, init });
    if (u.hostname === 'api.razorpay.com') {
      const b = JSON.parse(init.body);
      return new Response(JSON.stringify({ id: 'order_RP' + (++n), amount: b.amount, currency: b.currency }), { status: 200 });
    }
    const table = u.pathname.split('/').pop();
    const rows = tables[table];
    const m = init.method || 'GET';
    if (m === 'GET') return Response.json(filterRows(rows, u.searchParams));
    const body = init.body ? JSON.parse(init.body) : null;
    if (m === 'POST' && u.searchParams.get('on_conflict')) {
      const key = u.searchParams.get('on_conflict');
      const ex = rows.find(r => r[key] === body[key]);
      if (ex) { Object.assign(ex, body); return Response.json([ex]); }
      const row = { status: 'draft', ...body }; rows.push(row); return Response.json([row]);
    }
    if (m === 'POST') {
      const row = { id: crypto.randomUUID(), status: table === 'orders' ? 'created' : undefined, created_at: new Date().toISOString(), ...body };
      rows.push(row); return Response.json([row], { status: 201 });
    }
    if (m === 'PATCH') { const hit = filterRows(rows, u.searchParams); hit.forEach(r => Object.assign(r, body)); return Response.json(hit); }
    return new Response('no', { status: 400 });
  };
  return { tables, fetch, calls };
}
function fakeR2() {
  const m = new Map();
  return { m, get: async k => m.has(k) ? { json: async () => JSON.parse(m.get(k)) } : null, put: async (k, v) => { m.set(k, v); } };
}
const assets = { fetch: async req => new Response(`asset:${new URL(req.url).pathname}`, { status: 200 }) };
const envFor = () => ({
  SITE_URL: SITE, SUPABASE_URL: 'https://db.supabase.co', SUPABASE_SERVICE_KEY: 'sb_secret_test',
  RAZORPAY_KEY_ID: 'rzp_test_key', RAZORPAY_KEY_SECRET: 'rzp_secret', RAZORPAY_WEBHOOK_SECRET: 'wh_secret',
  ADMIN_TOKEN: 'admin-token-0123456789-abcdef', LINK_SECRET: 'link-secret-0123456789-abcdef',
  PAGES: fakeR2(), ASSETS: assets
});
const post = (path, body, headers = {}) => new Request(SITE + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const get = (path, headers = {}) => new Request(SITE + path, { headers });
const admin = { authorization: 'Bearer admin-token-0123456789-abcdef' };
const config = { template: 'gopuram', lang: 'both', brideEn: 'Ananya', brideTe: 'అనన్య', groomEn: 'Karthik', groomTe: 'కార్తీక్', date: '2027-02-19', time: '10:42', venue: 'Hall', address: 'Hyderabad', guests: 'Ravi Uncle\nSujatha Aunty' };

// --- tests -------------------------------------------------------------
test('health reports configuration without secrets', async () => {
  const res = await handle(get('/api/health'), envFor());
  const body = await res.json();
  assert.deepEqual(body, { ok: true, payments: true, database: true });
});

test('order uses the server price, not the browser amount', async () => {
  const env = envFor(), db = fakeDb();
  const res = await handle(post('/api/order', { package: 'premium', amount: 1, name: 'Surya', phone: '+91 98765 43210', weddingDate: '2027-02-19' }), env, db);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.amount, 149900);
  assert.equal(body.keyId, 'rzp_test_key');
  const rpCall = db.calls.find(c => c.url.hostname === 'api.razorpay.com');
  assert.equal(JSON.parse(rpCall.init.body).amount, 149900);
  assert.equal(db.tables.orders[0].rp_order_id, body.razorpayOrderId);
  assert.ok(!rpCall.init.headers.authorization.includes('rzp_secret'), 'secret is base64 encoded in Basic auth, not plain');
});

test('order rejects unknown package, bad phone and other sites', async () => {
  const env = envFor(), db = fakeDb();
  assert.equal((await handle(post('/api/order', { package: 'free', name: 'A', phone: '9876543210' }), env, db)).status, 400);
  assert.equal((await handle(post('/api/order', { package: 'basic', name: 'A', phone: 'call me' }), env, db)).status, 400);
  assert.equal((await handle(post('/api/order', { package: 'basic', name: 'A', phone: '9876543210' }, { origin: 'https://evil.example' }), env, db)).status, 403);
  assert.equal(db.tables.orders.length, 0);
});

test('payment verify marks the order paid only with a valid signature', async () => {
  const env = envFor(), db = fakeDb();
  const o = await (await handle(post('/api/order', { package: 'basic', name: 'A', phone: '9876543210' }), env, db)).json();
  const bad = await handle(post('/api/order/verify', { razorpay_order_id: o.razorpayOrderId, razorpay_payment_id: 'pay_1', razorpay_signature: 'nope' }), env, db);
  assert.equal(bad.status, 400);
  assert.equal(db.tables.orders[0].status, 'created');
  const sig = await hmacHex('rzp_secret', `${o.razorpayOrderId}|pay_1`);
  const ok = await handle(post('/api/order/verify', { razorpay_order_id: o.razorpayOrderId, razorpay_payment_id: 'pay_1', razorpay_signature: sig }), env, db);
  assert.equal(ok.status, 200);
  assert.equal(db.tables.orders[0].status, 'paid');
  assert.equal(db.tables.orders[0].rp_payment_id, 'pay_1');
});

test('webhook checks signature and amount', async () => {
  const env = envFor(), db = fakeDb();
  const o = await (await handle(post('/api/order', { package: 'luxury', name: 'A', phone: '9876543210' }), env, db)).json();
  const evt = amt => JSON.stringify({ event: 'order.paid', payload: { order: { entity: { id: o.razorpayOrderId, amount_paid: amt } }, payment: { entity: { id: 'pay_9', order_id: o.razorpayOrderId, amount: amt } } } });
  const hook = async (raw, sig) => handle(new Request(SITE + '/api/razorpay/webhook', { method: 'POST', headers: { 'x-razorpay-signature': sig }, body: raw }), env, db);
  assert.equal((await hook(evt(499900), 'forged')).status, 401);
  assert.equal(db.tables.orders[0].status, 'created');
  const low = evt(100);
  assert.equal((await hook(low, await hmacHex('wh_secret', low))).status, 200);
  assert.equal(db.tables.orders[0].status, 'created', 'underpaid order stays unpaid');
  const full = evt(499900);
  assert.equal((await hook(full, await hmacHex('wh_secret', full))).status, 200);
  assert.equal(db.tables.orders[0].status, 'paid');
});

test('couple publish keeps the guest list private and gives each guest a token', async () => {
  const env = envFor(), db = fakeDb();
  assert.equal((await handle(post('/api/admin/couples', { slug: 'ananya-weds-karthik', config }), env, db)).status, 401);
  assert.equal((await handle(post('/api/admin/couples', { slug: 'ananya-weds-karthik', config }, admin), env, db)).status, 200);
  const pub = await (await handle(post('/api/admin/couples/ananya-weds-karthik/publish', {}, admin), env, db)).json();
  assert.equal(pub.guests.length, 2);
  assert.equal(db.tables.couples[0].status, 'published');
  const token = new URL(pub.guests[0].url).searchParams.get('g');
  const page = await (await handle(get(`/c/ananya-weds-karthik.json?g=${token}`), env, db)).json();
  assert.equal(page.guest, 'Ravi Uncle');
  assert.equal(page.config.brideTe, 'అనన్య');
  assert.ok(!JSON.stringify(page).includes('Sujatha'), 'other guests are not exposed');
  assert.ok(!('guests' in page.config));
  const anon = await (await handle(get('/c/ananya-weds-karthik.json?g=zzzzzzzzzzzz'), env, db)).json();
  assert.equal(anon.guest, null);
  // republishing gives the same token, so links already sent keep working
  const again = await (await handle(post('/api/admin/couples/ananya-weds-karthik/publish', {}, admin), env, db)).json();
  assert.equal(again.guests[0].url, pub.guests[0].url);
});

test('RSVP only for published invitations, with validation', async () => {
  const env = envFor(), db = fakeDb();
  const r = { couple: 'ananya-weds-karthik', name: 'Ravi', coming: true, count: 3, msg: 'Congratulations' };
  assert.equal((await handle(post('/api/rsvp', r), env, db)).status, 404);
  await handle(post('/api/admin/couples', { slug: 'ananya-weds-karthik', config }, admin), env, db);
  await handle(post('/api/admin/couples/ananya-weds-karthik/publish', {}, admin), env, db);
  assert.equal((await handle(post('/api/rsvp', r), env, db)).status, 200);
  assert.equal(db.tables.rsvps[0].people, 3);
  assert.equal((await handle(post('/api/rsvp', { ...r, count: 50 }), env, db)).status, 400);
  assert.equal((await handle(post('/api/rsvp', { ...r, website: 'http://spam' }), env, db)).status, 400);
  assert.equal((await handle(post('/api/rsvp', { ...r, couple: '../etc' }), env, db)).status, 400);
  assert.equal((await handle(post('/api/rsvp', 'not json'), env, db)).status, 400);
  const list = await (await handle(get('/api/admin/couples/ananya-weds-karthik/rsvps', admin), env, db)).json();
  assert.equal(list.length, 1);
});

test('guest invitation path serves invite.html; other paths go to static files', async () => {
  const env = envFor(), db = fakeDb();
  assert.equal(await (await handle(get('/i/ananya-weds-karthik?g=abc'), env, db)).text(), 'asset:/invite.html');
  assert.equal(await (await handle(get('/styles.css'), env, db)).text(), 'asset:/styles.css');
  assert.equal((await handle(get('/api/nothing'), env, db)).status, 404);
});

test('missing configuration answers 503 instead of crashing', async () => {
  const env = { ...envFor(), SUPABASE_URL: '', RAZORPAY_KEY_SECRET: '' };
  const res = await handle(post('/api/order', { package: 'basic', name: 'A', phone: '9876543210' }), env, fakeDb());
  assert.equal(res.status, 503);
});
