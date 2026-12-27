// Framework-free request router. All dependencies are injected so tests can use fakes.
import type { DataStore } from "./data.ts";
import type { RazorpayClient } from "./razorpay.ts";
import { verifyPaymentSignature } from "./razorpay.ts";
import { isPlausibleToken, validateGiftAmount, validateRsvp } from "./validation.ts";

export interface AppEnv {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  ALLOWED_ORIGINS?: string;
}

export interface AppDeps {
  store: DataStore;
  razorpay: RazorpayClient;
  env: AppEnv;
}

class HttpError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error));
    this.status = status;
    this.body = body;
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, { error: "invalid_json" });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new HttpError(400, { error: "invalid_json" });
  return body as Record<string, unknown>;
}

function withCors(res: Response, req: Request, env: AppEnv): Response {
  const origin = req.headers.get("origin");
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) {
    res.headers.set("access-control-allow-origin", origin);
    res.headers.set("vary", "origin");
    res.headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
    res.headers.set("access-control-allow-headers", "content-type");
    res.headers.set("access-control-max-age", "600");
  }
  return res;
}

export function createApp(deps: AppDeps): (req: Request) => Promise<Response> {
  const { store, razorpay, env } = deps;

  async function guestFromToken(token: unknown) {
    if (!isPlausibleToken(token)) throw new HttpError(404, { error: "invite_not_found" });
    const guest = await store.getGuestByToken(token);
    if (!guest) throw new HttpError(404, { error: "invite_not_found" });
    return guest;
  }

  async function getInvite(token: string): Promise<Response> {
    const guest = await guestFromToken(token);
    const [wedding, events, rsvp] = await Promise.all([
      store.getWedding(guest.wedding_id),
      store.getEventsForGuest(guest.id),
      store.getRsvp(guest.id),
    ]);
    if (!wedding) throw new HttpError(404, { error: "invite_not_found" });
    return json(200, {
      guest: { display_name: guest.display_name, allowed_count: guest.allowed_count },
      wedding: { slug: wedding.slug, bride_name: wedding.bride_name, groom_name: wedding.groom_name, hashtag: wedding.hashtag },
      events: events.map((e) => ({
        kind: e.kind,
        starts_at: e.starts_at,
        ends_at: e.ends_at,
        venue_name: e.venue_name,
        venue_address: e.venue_address,
        map_url: e.map_url,
      })),
      rsvp: rsvp
        ? { attending: rsvp.attending, headcount: rsvp.headcount, meal: rsvp.meal, message: rsvp.message, updated_at: rsvp.updated_at }
        : null,
    });
  }

  async function postRsvp(req: Request): Promise<Response> {
    const body = await readJson(req);
    const guest = await guestFromToken(body.token);
    const result = validateRsvp(body, guest.allowed_count);
    if (!result.ok) return json(400, { error: "validation_failed", fields: result.errors });
    const saved = await store.upsertRsvp(guest.id, result.value);
    return json(200, {
      ok: true,
      rsvp: { attending: saved.attending, headcount: saved.headcount, meal: saved.meal, message: saved.message, updated_at: saved.updated_at },
    });
  }

  async function postGiftOrder(req: Request): Promise<Response> {
    const body = await readJson(req);
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json(503, { error: "payments_not_configured" });
    const guest = await guestFromToken(body.token);
    const amount = validateGiftAmount(body.amount);
    if (!amount.ok) return json(400, { error: "invalid_amount" });
    const amountPaise = amount.rupees * 100;
    let order;
    try {
      order = await razorpay.createOrder({
        amountPaise,
        currency: "INR",
        receipt: `gift_${Date.now().toString(36)}`,
        notes: { purpose: "wedding_gift" },
      });
    } catch {
      return json(502, { error: "payment_provider_unavailable" });
    }
    await store.createGiftPayment({
      wedding_id: guest.wedding_id,
      guest_id: guest.id,
      razorpay_order_id: order.id,
      amount_paise: amountPaise,
      currency: "INR",
    });
    return json(200, { order_id: order.id, amount_paise: amountPaise, currency: "INR", key_id: env.RAZORPAY_KEY_ID });
  }

  async function postGiftVerify(req: Request): Promise<Response> {
    const body = await readJson(req);
    const orderId = body.razorpay_order_id;
    const paymentId = body.razorpay_payment_id;
    const signature = body.razorpay_signature;
    if (typeof orderId !== "string" || !orderId || typeof paymentId !== "string" || !paymentId || typeof signature !== "string") {
      return json(400, { error: "missing_fields" });
    }
    const gift = await store.getGiftPaymentByOrderId(orderId);
    if (!gift) return json(404, { error: "unknown_order" });

    const check = await verifyPaymentSignature({ orderId, paymentId, signature, secret: env.RAZORPAY_KEY_SECRET });
    if (!check.ok) {
      if (check.reason === "missing_secret") return json(503, { error: "payments_not_configured" });
      return json(400, { error: "invalid_signature" });
    }

    if (gift.status === "paid") {
      if (gift.razorpay_payment_id === paymentId) return json(200, { status: "paid", order_id: orderId });
      return json(409, { error: "order_already_paid" });
    }
    await store.markGiftPaymentPaid(orderId, paymentId);
    return json(200, { status: "paid", order_id: orderId });
  }

  async function route(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });

    const inviteMatch = pathname.match(/^\/api\/invite\/([^/]+)$/);
    if (inviteMatch) {
      if (req.method !== "GET") return json(405, { error: "method_not_allowed" });
      return getInvite(decodeURIComponent(inviteMatch[1]));
    }
    const posts: Record<string, (r: Request) => Promise<Response>> = {
      "/api/rsvp": postRsvp,
      "/api/gift/order": postGiftOrder,
      "/api/gift/verify": postGiftVerify,
    };
    const handler = posts[pathname];
    if (handler) {
      if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
      return handler(req);
    }
    return json(404, { error: "not_found" });
  }

  return async (req: Request) => {
    let res: Response;
    try {
      res = await route(req);
    } catch (err) {
      if (err instanceof HttpError) res = json(err.status, err.body);
      else {
        console.error("unhandled", err instanceof Error ? err.name : "unknown");
        res = json(500, { error: "internal_error" });
      }
    }
    return withCors(res, req, env);
  };
}
