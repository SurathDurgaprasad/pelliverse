// Framework-free request router. All dependencies are injected so tests can use fakes.
import type { DataStore } from "./data.ts";
import type { RazorpayClient } from "./razorpay.ts";
import { timingSafeEqualHex, verifyPaymentSignature, verifyWebhookSignature } from "./razorpay.ts";
import { PACKAGES, packagePricePaise } from "./packages.ts";
import { isPlausibleToken, validateGiftAmount, validatePackageOrder, validateRsvp } from "./validation.ts";

export interface AppEnv {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  /** Secret set on the Razorpay webhook (Dashboard > Webhooks). Webhooks are refused without it. */
  RAZORPAY_WEBHOOK_SECRET?: string;
  /** Bearer token for /api/admin/*; at least 24 characters, otherwise admin calls are refused. */
  ADMIN_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
}

export const ADMIN_TOKEN_MIN = 24;
const WEBHOOK_BODY_MAX = 64 * 1024;

/** What /api/health reports. Booleans only: never a key, URL or count. */
export function healthStatus(env: AppEnv, databaseConfigured: boolean) {
  return {
    ok: true,
    database: databaseConfigured,
    payments: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET),
    webhook: Boolean(env.RAZORPAY_WEBHOOK_SECRET),
  };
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

function allowedOrigins(env: AppEnv): string[] {
  return (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * Browser POSTs must be JSON and, when they carry an Origin, come from an allowed origin.
 * This blocks cross-site form posts (which cannot send application/json without a preflight).
 */
function checkBrowserPost(req: Request, env: AppEnv) {
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.toLowerCase().includes("application/json")) throw new HttpError(415, { error: "json_required" });
  const origin = req.headers.get("origin");
  if (origin && !allowedOrigins(env).includes(origin)) throw new HttpError(403, { error: "origin_not_allowed" });
}

function withCors(res: Response, req: Request, env: AppEnv): Response {
  const origin = req.headers.get("origin");
  if (origin && allowedOrigins(env).includes(origin)) {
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

  /** The fields Razorpay Checkout hands back; anything else the client sends (e.g. status) is ignored. */
  function checkoutFields(body: Record<string, unknown>) {
    const orderId = body.razorpay_order_id;
    const paymentId = body.razorpay_payment_id;
    const signature = body.razorpay_signature;
    if (typeof orderId !== "string" || !orderId || typeof paymentId !== "string" || !paymentId || typeof signature !== "string") {
      throw new HttpError(400, { error: "missing_fields" });
    }
    return { orderId, paymentId, signature };
  }

  /**
   * Shared by gifts and package orders: the row must be one the server created, the signature must
   * verify with the key secret, repeating the same payment is idempotent, a different payment is 409.
   */
  async function verifyCheckout(
    fields: { orderId: string; paymentId: string; signature: string },
    row: { status: string; razorpay_payment_id: string | null } | null,
    markPaid: () => Promise<unknown>,
  ): Promise<Response> {
    const { orderId, paymentId, signature } = fields;
    if (!row) return json(404, { error: "unknown_order" });

    const check = await verifyPaymentSignature({ orderId, paymentId, signature, secret: env.RAZORPAY_KEY_SECRET });
    if (!check.ok) {
      if (check.reason === "missing_secret") return json(503, { error: "payments_not_configured" });
      return json(400, { error: "invalid_signature" });
    }

    if (row.status === "paid") {
      if (row.razorpay_payment_id === paymentId) return json(200, { status: "paid", order_id: orderId });
      return json(409, { error: "order_already_paid" });
    }
    await markPaid();
    return json(200, { status: "paid", order_id: orderId });
  }

  async function postGiftVerify(req: Request): Promise<Response> {
    const fields = checkoutFields(await readJson(req));
    const gift = await store.getGiftPaymentByOrderId(fields.orderId);
    return verifyCheckout(fields, gift, () => store.markGiftPaymentPaid(fields.orderId, fields.paymentId));
  }

  // ---------- package orders (couples buying an invitation) ----------

  async function postOrder(req: Request): Promise<Response> {
    const body = await readJson(req);
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return json(503, { error: "payments_not_configured" });
    const result = validatePackageOrder(body);
    if (!result.ok) return json(400, { error: "validation_failed", fields: result.errors });
    const input = result.value;
    const amountPaise = packagePricePaise(input.package); // price from the server list, never the browser
    let order;
    try {
      order = await razorpay.createOrder({
        amountPaise,
        currency: "INR",
        receipt: `pkg_${Date.now().toString(36)}`,
        notes: { purpose: "package_order", package: input.package },
      });
    } catch {
      return json(502, { error: "payment_provider_unavailable" });
    }
    await store.createPackageOrder({ ...input, amount_paise: amountPaise, currency: "INR", razorpay_order_id: order.id });
    return json(200, {
      order_id: order.id,
      amount_paise: amountPaise,
      currency: "INR",
      key_id: env.RAZORPAY_KEY_ID,
      package: { id: input.package, name: PACKAGES[input.package].name },
    });
  }

  async function postOrderVerify(req: Request): Promise<Response> {
    const fields = checkoutFields(await readJson(req));
    const row = await store.getPackageOrderByOrderId(fields.orderId);
    return verifyCheckout(fields, row, () => store.markPackageOrderPaid(fields.orderId, fields.paymentId));
  }

  // ---------- Razorpay webhook (server to server; backs up the browser's verify call) ----------

  async function postWebhook(req: Request): Promise<Response> {
    if (Number(req.headers.get("content-length") ?? 0) > WEBHOOK_BODY_MAX) return json(413, { error: "too_large" });
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > WEBHOOK_BODY_MAX) return json(413, { error: "too_large" });
    const check = await verifyWebhookSignature({
      rawBody: raw,
      signature: req.headers.get("x-razorpay-signature"),
      secret: env.RAZORPAY_WEBHOOK_SECRET,
    });
    if (!check.ok) {
      if (check.reason === "missing_secret") return json(503, { error: "webhook_not_configured" });
      return json(401, { error: "invalid_signature" });
    }
    let evt: any;
    try {
      evt = JSON.parse(raw);
    } catch {
      return json(400, { error: "invalid_json" });
    }
    const payment = evt?.payload?.payment?.entity;
    const order = evt?.payload?.order?.entity;
    const orderId: unknown = order?.id ?? payment?.order_id;
    if (typeof orderId !== "string" || !orderId) return json(200, { received: true });

    if (evt.event === "order.paid" || evt.event === "payment.captured") {
      const paymentId: unknown = payment?.id;
      const paid: unknown = order?.amount_paid ?? payment?.amount;
      if (typeof paymentId !== "string" || typeof paid !== "number") return json(200, { received: true });
      const pkg = await store.getPackageOrderByOrderId(orderId);
      const gift = pkg ? null : await store.getGiftPaymentByOrderId(orderId);
      const row = pkg ?? gift;
      if (!row) {
        console.warn("webhook: unknown order");
      } else if (paid < row.amount_paise) {
        console.warn("webhook: amount below the order amount; not marked paid");
      } else if (row.status !== "paid") {
        if (pkg) await store.markPackageOrderPaid(orderId, paymentId);
        else await store.markGiftPaymentPaid(orderId, paymentId);
      }
    } else if (evt.event === "payment.failed") {
      await store.markPackageOrderFailed(orderId);
    }
    return json(200, { received: true });
  }

  // ---------- admin (Authorization: Bearer ADMIN_TOKEN) ----------

  function requireAdmin(req: Request) {
    const token = env.ADMIN_TOKEN ?? "";
    const header = req.headers.get("authorization") ?? "";
    if (token.length < ADMIN_TOKEN_MIN || !timingSafeEqualHex(header, `Bearer ${token}`)) {
      throw new HttpError(401, { error: "unauthorized" });
    }
  }

  async function getAdminOrders(req: Request): Promise<Response> {
    requireAdmin(req);
    const params = new URL(req.url).searchParams;
    const status = params.get("status");
    if (status !== null && status !== "created" && status !== "paid" && status !== "failed") {
      return json(400, { error: "invalid_status" });
    }
    const limitRaw = Number(params.get("limit") ?? 100);
    const limit = Number.isInteger(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 100;
    const orders = await store.listPackageOrders({ status: status ?? undefined, limit });
    return json(200, { orders });
  }

  async function route(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });

    const inviteMatch = pathname.match(/^\/api\/invite\/([^/]+)$/);
    if (inviteMatch) {
      if (req.method !== "GET") return json(405, { error: "method_not_allowed" });
      return getInvite(decodeURIComponent(inviteMatch[1]));
    }
    const gets: Record<string, (r: Request) => Promise<Response>> = {
      "/api/health": async () => json(200, healthStatus(env, true)),
      "/api/admin/orders": getAdminOrders,
    };
    // Browser POSTs: JSON only, from an allowed origin when an Origin is sent.
    const posts: Record<string, (r: Request) => Promise<Response>> = {
      "/api/rsvp": postRsvp,
      "/api/gift/order": postGiftOrder,
      "/api/gift/verify": postGiftVerify,
      "/api/order": postOrder,
      "/api/order/verify": postOrderVerify,
    };
    if (gets[pathname]) {
      if (req.method !== "GET") return json(405, { error: "method_not_allowed" });
      return gets[pathname](req);
    }
    if (posts[pathname]) {
      if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
      checkBrowserPost(req, env);
      return posts[pathname](req);
    }
    if (pathname === "/api/razorpay/webhook") {
      if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
      return postWebhook(req);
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
