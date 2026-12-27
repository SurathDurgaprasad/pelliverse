// PelliVerse Cloudflare Worker.
// Static site files are served by Workers static assets; this Worker answers /api/*, /i/* and /c/*.
//
// Bindings (wrangler.toml): ASSETS (static assets), PAGES (R2 bucket for published invitations).
// Vars: SITE_URL, SUPABASE_URL, RAZORPAY_KEY_ID.
// Secrets: SUPABASE_SERVICE_KEY, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, ADMIN_TOKEN, LINK_SECRET.
import { HttpError, json, errorResponse, readJson, readText, checkOrigin } from './http.js';
import { safeEqual, guestToken } from './crypto.js';
import { PACKAGES, amountPaise } from './packages.js';
import * as v from './validate.js';
import { supabase } from './supabase.js';
import { createOrder, verifyPayment, verifyWebhook } from './razorpay.js';

const PUBLISHED_KEY = s => `couples/${s}.json`;

export async function handle(req, env, deps = {}) {
  const f = deps.fetch || fetch;
  const url = new URL(req.url);
  const p = url.pathname;
  const m = req.method;
  try {
    if (p === '/api/health') return json({ ok: true, payments: !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET), database: !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) });

    // ----- orders -----
    if (p === '/api/order' && m === 'POST') {
      checkOrigin(req, env);
      const o = v.order(await readJson(req, 4096));
      const db = supabase(env, f);
      const row = await db.insert('orders', { ...o, amount_paise: amountPaise(o.package) });
      const rp = await createOrder(env, { amountPaise: row.amount_paise, receipt: row.id.slice(0, 36), notes: { order_id: row.id, package: o.package } }, f);
      await db.update('orders', { id: `eq.${row.id}` }, { rp_order_id: rp.id });
      return json({ orderId: row.id, razorpayOrderId: rp.id, amount: row.amount_paise, currency: 'INR', keyId: env.RAZORPAY_KEY_ID, package: PACKAGES[o.package].name });
    }

    if (p === '/api/order/verify' && m === 'POST') {
      checkOrigin(req, env);
      const b = await readJson(req, 2048);
      const ok = await verifyPayment(env, { orderId: b.razorpay_order_id, paymentId: b.razorpay_payment_id, signature: b.razorpay_signature });
      if (!ok) throw new HttpError(400, 'We could not confirm this payment. If money left your account, contact us and we will check.');
      await markPaid(supabase(env, f), b.razorpay_order_id, b.razorpay_payment_id);
      return json({ paid: true });
    }

    if (p === '/api/razorpay/webhook' && m === 'POST') {
      const raw = await readText(req, 64 * 1024);
      if (!(await verifyWebhook(env, raw, req.headers.get('x-razorpay-signature')))) return json({ error: 'bad signature' }, 401);
      const evt = JSON.parse(raw);
      const pay = evt.payload?.payment?.entity, ord = evt.payload?.order?.entity;
      const db = supabase(env, f);
      if (evt.event === 'order.paid' || evt.event === 'payment.captured') {
        const rpOrder = ord?.id || pay?.order_id;
        const paid = ord?.amount_paid ?? pay?.amount;
        const [row] = await db.select('orders', { rp_order_id: `eq.${rpOrder}`, select: 'id,amount_paise,status' });
        if (row && paid >= row.amount_paise) await markPaid(db, rpOrder, pay?.id);
        else console.warn('webhook amount or order mismatch', rpOrder, paid);
      } else if (evt.event === 'payment.failed' && pay?.order_id) {
        await db.update('orders', { rp_order_id: `eq.${pay.order_id}`, status: 'eq.created' }, { status: 'failed' });
      }
      return json({ received: true });
    }

    // ----- RSVP -----
    if (p === '/api/rsvp' && m === 'POST') {
      checkOrigin(req, env);
      const r = v.rsvp(await readJson(req, 4096));
      const db = supabase(env, f);
      const [couple] = await db.select('couples', { slug: `eq.${r.couple_slug}`, status: 'eq.published', select: 'slug' });
      if (!couple) throw new HttpError(404, 'This invitation is not open for replies.');
      await db.insert('rsvps', r);
      return json({ saved: true });
    }

    // ----- published invitations (read from R2, so they work without the database) -----
    const cm = p.match(/^\/c\/([a-z0-9-]{1,80})\.json$/);
    if (cm && m === 'GET') {
      const obj = await env.PAGES.get(PUBLISHED_KEY(cm[1]));
      if (!obj) throw new HttpError(404, 'Invitation not found.');
      const pub = await obj.json();
      const g = url.searchParams.get('g');
      // Only the one guest's name is returned; the guest list itself never leaves the server.
      return json({ slug: cm[1], config: pub.config, guest: g && pub.guests ? pub.guests[g] || null : null }, 200, { 'cache-control': 'public, max-age=60' });
    }
    if (/^\/i\/[a-z0-9-]{1,80}\/?$/.test(p) && m === 'GET') {
      let res = await env.ASSETS.fetch(new Request(new URL('/invite.html', url), req));
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) res = await env.ASSETS.fetch(new Request(new URL(res.headers.get('location'), url), req));
      return res;
    }

    // ----- admin (Bearer ADMIN_TOKEN) -----
    if (p.startsWith('/api/admin/')) {
      requireAdmin(req, env);
      const db = supabase(env, f);
      if (p === '/api/admin/orders' && m === 'GET') {
        const q = { select: '*', order: 'created_at.desc', limit: '200' };
        if (url.searchParams.get('status')) q.status = `eq.${url.searchParams.get('status')}`;
        return json(await db.select('orders', q));
      }
      if (p === '/api/admin/couples' && m === 'POST') {
        const b = await readJson(req, 32 * 1024);
        const row = await db.upsert('couples', { slug: v.slug(b.slug, 'slug'), config: v.coupleConfig(b.config), order_id: b.orderId || null }, 'slug');
        return json(row);
      }
      const pm = p.match(/^\/api\/admin\/couples\/([a-z0-9-]{1,80})\/(publish|rsvps)$/);
      if (pm && pm[2] === 'publish' && m === 'POST') return json(await publish(env, db, pm[1], url.origin));
      if (pm && pm[2] === 'rsvps' && m === 'GET') return json(await db.select('rsvps', { couple_slug: `eq.${pm[1]}`, select: '*', order: 'created_at.desc' }));
    }

    if (p.startsWith('/api/')) throw new HttpError(404, 'Not found.');
    return env.ASSETS.fetch(req);
  } catch (err) {
    return errorResponse(err);
  }
}

function requireAdmin(req, env) {
  const h = req.headers.get('authorization') || '';
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 24 || !safeEqual(h, `Bearer ${env.ADMIN_TOKEN}`)) throw new HttpError(401, 'Not allowed.');
}

// Marks an order paid once; repeated calls (checkout callback + webhook) change nothing.
async function markPaid(db, rpOrderId, paymentId) {
  await db.update('orders', { rp_order_id: `eq.${rpOrderId}`, status: 'neq.paid' }, { status: 'paid', rp_payment_id: paymentId || null, paid_at: new Date().toISOString() });
}

// Copies a couple's settings to R2 as the public invitation, with a private token per guest.
async function publish(env, db, slug, origin) {
  if (!env.LINK_SECRET || env.LINK_SECRET.length < 24) throw new HttpError(503, 'LINK_SECRET is not set.');
  const [row] = await db.select('couples', { slug: `eq.${slug}`, select: 'slug,config' });
  if (!row) throw new HttpError(404, 'No couple with that link name.');
  const { guests: guestText, ...config } = v.coupleConfig(row.config);
  const names = String(guestText || '').split('\n').map(s => s.trim()).filter(Boolean);
  const guests = {}, links = [];
  for (const name of names) {
    const t = await guestToken(env.LINK_SECRET, slug, name);
    guests[t] = name;
    links.push({ name, url: `${origin}/i/${slug}?g=${t}` });
  }
  await env.PAGES.put(PUBLISHED_KEY(slug), JSON.stringify({ config, guests, publishedAt: new Date().toISOString() }), { httpMetadata: { contentType: 'application/json' } });
  await db.update('couples', { slug: `eq.${slug}` }, { status: 'published' });
  return { slug, url: `${origin}/i/${slug}`, guests: links };
}

export default { fetch: (req, env) => handle(req, env) };
