// Package orders, the Razorpay webhook, /api/health and /api/admin/orders (carried over from the
// cloud build and ported onto the laptop build's app). Fakes only: no network, no real keys.
import { describe, it, expect, beforeEach } from "vitest";
import { createApp, type AppEnv } from "../src/app.ts";
import { hmacSha256Hex } from "../src/razorpay.ts";
import { PACKAGES } from "../src/packages.ts";
import { validatePackageOrder, isIsoDate } from "../src/validation.ts";
import { MemoryStore, FakeRazorpay, sampleFixture, TOKENS } from "./fakes/memory-store.ts";
import worker from "../src/index.ts";

const SECRET = "unit_test_secret";
const WEBHOOK_SECRET = "unit_test_webhook_secret";
const ADMIN = "a".repeat(32);
const ORIGIN = "http://localhost:8787";
let store: MemoryStore;
let rzp: FakeRazorpay;
let env: AppEnv;
let app: (req: Request) => Promise<Response>;

beforeEach(() => {
  store = new MemoryStore(sampleFixture());
  rzp = new FakeRazorpay();
  env = {
    RAZORPAY_KEY_ID: "rzp_test_dummy",
    RAZORPAY_KEY_SECRET: SECRET,
    RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    ADMIN_TOKEN: ADMIN,
    ALLOWED_ORIGINS: ORIGIN,
  };
  app = createApp({ store, razorpay: rzp, env });
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app(
    new Request(`https://api.test${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const get = (path: string, headers: Record<string, string> = {}) => app(new Request(`https://api.test${path}`, { headers }));

const ORDER = { package: "premium", name: "Sample Customer", phone: "+91 90000 00011", email: "customer@example.com", wedding_date: "2027-02-13", note: "Telugu and English" };

async function makeOrder(body: Record<string, unknown> = ORDER): Promise<string> {
  const res = await post("/api/order", body);
  expect(res.status).toBe(200);
  return ((await res.json()) as any).order_id;
}

async function webhook(evt: unknown, secret = WEBHOOK_SECRET) {
  const raw = JSON.stringify(evt);
  return app(
    new Request("https://api.test/api/razorpay/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-razorpay-signature": await hmacSha256Hex(secret, raw) },
      body: raw,
    }),
  );
}
const paidEvent = (orderId: string, amount: number, paymentId = "pay_WH1") => ({
  event: "order.paid",
  payload: { payment: { entity: { id: paymentId, order_id: orderId, amount } }, order: { entity: { id: orderId, amount_paid: amount } } },
});

describe("validatePackageOrder", () => {
  it("accepts a complete order and normalises whitespace", () => {
    const r = validatePackageOrder({ ...ORDER, name: "  Sample   Customer ", email: "" });
    expect(r).toEqual({
      ok: true,
      value: { package: "premium", customer_name: "Sample Customer", phone: "+91 90000 00011", email: null, wedding_date: "2027-02-13", note: "Telugu and English" },
    });
  });
  it("rejects unknown packages, missing name/phone, bad phone, email and dates, and long notes", () => {
    const r = validatePackageOrder({ package: "gold", name: "", phone: "abc", email: "x@", wedding_date: "2027-02-30", note: "n".repeat(501) });
    expect(r).toEqual({ ok: false, errors: { package: "invalid", name: "required", phone: "invalid", email: "invalid", wedding_date: "invalid", note: "too_long" } });
    expect(validatePackageOrder({ package: "basic", name: "A" })).toMatchObject({ ok: false, errors: { phone: "required" } });
    expect(validatePackageOrder({ package: "toString", name: "A", phone: "9000000011" })).toMatchObject({ ok: false, errors: { package: "invalid" } });
  });
  it("checks real calendar dates", () => {
    expect(isIsoDate("2027-02-28")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("13-02-2027")).toBe(false);
  });
});

describe("POST /api/order", () => {
  it("takes the price from the server list, ignoring any amount the browser sends", async () => {
    const res = await post("/api/order", { ...ORDER, amount: 1, amount_paise: 100 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toMatchObject({ amount_paise: PACKAGES.premium.rupees * 100, currency: "INR", key_id: "rzp_test_dummy", package: { id: "premium", name: "Premium" } });
    expect(rzp.orders[0].amountPaise).toBe(149900);
    const row = store.orders.get(body.order_id);
    expect(row).toMatchObject({ status: "created", amount_paise: 149900, customer_name: "Sample Customer", package: "premium" });
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });
  it("returns field errors for invalid input and creates nothing", async () => {
    const res = await post("/api/order", { package: "premium" });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).fields).toMatchObject({ name: "required", phone: "required" });
    expect(rzp.orders).toHaveLength(0);
  });
  it("503 when payment keys are missing, 502 when Razorpay fails", async () => {
    env.RAZORPAY_KEY_SECRET = undefined;
    expect((await post("/api/order", ORDER)).status).toBe(503);
    env.RAZORPAY_KEY_SECRET = SECRET;
    rzp.fail = true;
    const res = await post("/api/order", ORDER);
    expect(res.status).toBe(502);
    expect(store.orders.size).toBe(0);
  });
});

describe("POST /api/order/verify", () => {
  it("marks paid only on a valid signature, is idempotent, and 409s a different payment", async () => {
    const orderId = await makeOrder();
    const bad = await post("/api/order/verify", { razorpay_order_id: orderId, razorpay_payment_id: "pay_1", razorpay_signature: "0".repeat(64), status: "paid" });
    expect(bad.status).toBe(400);
    expect(store.orders.get(orderId)?.status).toBe("created");

    const sig = await hmacSha256Hex(SECRET, `${orderId}|pay_1`);
    const ok = await post("/api/order/verify", { razorpay_order_id: orderId, razorpay_payment_id: "pay_1", razorpay_signature: sig });
    expect(await ok.json()).toEqual({ status: "paid", order_id: orderId });
    expect(store.orders.get(orderId)).toMatchObject({ status: "paid", razorpay_payment_id: "pay_1" });
    expect((await post("/api/order/verify", { razorpay_order_id: orderId, razorpay_payment_id: "pay_1", razorpay_signature: sig })).status).toBe(200);

    const sig2 = await hmacSha256Hex(SECRET, `${orderId}|pay_2`);
    expect((await post("/api/order/verify", { razorpay_order_id: orderId, razorpay_payment_id: "pay_2", razorpay_signature: sig2 })).status).toBe(409);
  });
  it("404s an order the server never created; a gift order id is not a package order", async () => {
    const sig = await hmacSha256Hex(SECRET, `order_NOPE|pay_1`);
    expect((await post("/api/order/verify", { razorpay_order_id: "order_NOPE", razorpay_payment_id: "pay_1", razorpay_signature: sig })).status).toBe(404);
    const gift = (await (await post("/api/gift/order", { token: TOKENS.ravi, amount: 516 })).json()) as any;
    const gsig = await hmacSha256Hex(SECRET, `${gift.order_id}|pay_1`);
    expect((await post("/api/order/verify", { razorpay_order_id: gift.order_id, razorpay_payment_id: "pay_1", razorpay_signature: gsig })).status).toBe(404);
  });
});

describe("browser POST guard", () => {
  it("rejects a non-JSON content type (cross-site form posts) with 415", async () => {
    const res = await post("/api/order", JSON.stringify(ORDER), { "content-type": "text/plain" });
    expect(res.status).toBe(415);
    expect(rzp.orders).toHaveLength(0);
  });
  it("rejects a POST from an origin that is not allowed with 403", async () => {
    const res = await post("/api/rsvp", { token: TOKENS.ravi, attending: false }, { origin: "https://evil.example.com" });
    expect(res.status).toBe(403);
    expect(store.rsvps.size).toBe(0);
  });
});

describe("POST /api/razorpay/webhook", () => {
  it("marks a package order paid on order.paid with a valid webhook signature, once", async () => {
    const orderId = await makeOrder();
    const res = await webhook(paidEvent(orderId, 149900));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(store.orders.get(orderId)).toMatchObject({ status: "paid", razorpay_payment_id: "pay_WH1" });
    expect((await webhook(paidEvent(orderId, 149900, "pay_WH2"))).status).toBe(200);
    expect(store.orders.get(orderId)?.razorpay_payment_id).toBe("pay_WH1");
  });
  it("also confirms gift payments (payment.captured)", async () => {
    const gift = (await (await post("/api/gift/order", { token: TOKENS.lakshmi, amount: 1116 })).json()) as any;
    const evt = { event: "payment.captured", payload: { payment: { entity: { id: "pay_G1", order_id: gift.order_id, amount: 111600 } } } };
    expect((await webhook(evt)).status).toBe(200);
    expect(store.gifts.get(gift.order_id)).toMatchObject({ status: "paid", razorpay_payment_id: "pay_G1" });
  });
  it("rejects a forged or wrongly keyed signature with 401 and changes nothing", async () => {
    const orderId = await makeOrder();
    expect((await webhook(paidEvent(orderId, 149900), "wrong_secret")).status).toBe(401);
    const raw = JSON.stringify(paidEvent(orderId, 149900));
    const noSig = await app(new Request("https://api.test/api/razorpay/webhook", { method: "POST", body: raw }));
    expect(noSig.status).toBe(401);
    expect(store.orders.get(orderId)?.status).toBe("created");
  });
  it("fails closed with 503 when the webhook secret is not set", async () => {
    const orderId = await makeOrder();
    env.RAZORPAY_WEBHOOK_SECRET = undefined;
    expect((await webhook(paidEvent(orderId, 149900))).status).toBe(503);
    expect(store.orders.get(orderId)?.status).toBe("created");
  });
  it("does not mark paid when the paid amount is below the order amount", async () => {
    const orderId = await makeOrder();
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect((await webhook(paidEvent(orderId, 100))).status).toBe(200);
    } finally {
      console.warn = warn;
    }
    expect(store.orders.get(orderId)?.status).toBe("created");
  });
  it("marks a still-created order failed on payment.failed, and a later success still counts", async () => {
    const orderId = await makeOrder();
    const failed = { event: "payment.failed", payload: { payment: { entity: { id: "pay_F", order_id: orderId, amount: 149900 } } } };
    expect((await webhook(failed)).status).toBe(200);
    expect(store.orders.get(orderId)?.status).toBe("failed");
    await webhook(paidEvent(orderId, 149900, "pay_RETRY"));
    expect(store.orders.get(orderId)).toMatchObject({ status: "paid", razorpay_payment_id: "pay_RETRY" });
    await webhook(failed);
    expect(store.orders.get(orderId)?.status).toBe("paid");
  });
  it("is not subject to the browser origin guard but only accepts POST", async () => {
    expect((await get("/api/razorpay/webhook")).status).toBe(405);
  });
});

describe("GET /api/admin/orders", () => {
  it("needs the exact bearer token", async () => {
    expect((await get("/api/admin/orders")).status).toBe(401);
    expect((await get("/api/admin/orders", { authorization: `Bearer ${ADMIN}x` })).status).toBe(401);
    expect((await get("/api/admin/orders", { authorization: ADMIN })).status).toBe(401);
  });
  it("is refused for everyone when ADMIN_TOKEN is missing or shorter than 24 characters", async () => {
    env.ADMIN_TOKEN = "short";
    expect((await get("/api/admin/orders", { authorization: "Bearer short" })).status).toBe(401);
    env.ADMIN_TOKEN = undefined;
    expect((await get("/api/admin/orders", { authorization: "Bearer " })).status).toBe(401);
  });
  it("lists orders newest first and filters by status", async () => {
    const first = await makeOrder();
    const second = await makeOrder({ ...ORDER, package: "basic" });
    await webhook(paidEvent(first, 149900));
    const all = (await (await get("/api/admin/orders", { authorization: `Bearer ${ADMIN}` })).json()) as any;
    expect(all.orders.map((o: any) => o.razorpay_order_id)).toEqual([second, first]);
    const paid = (await (await get("/api/admin/orders?status=paid", { authorization: `Bearer ${ADMIN}` })).json()) as any;
    expect(paid.orders.map((o: any) => o.razorpay_order_id)).toEqual([first]);
    expect((await get("/api/admin/orders?status=weird", { authorization: `Bearer ${ADMIN}` })).status).toBe(400);
  });
});

describe("GET /api/health", () => {
  it("reports configuration as booleans only", async () => {
    const res = await get("/api/health");
    expect(await res.json()).toEqual({ ok: true, database: true, payments: true, webhook: true });
  });
  it("answers from the entry point even before Supabase is configured", async () => {
    const res = await worker.fetch(new Request("https://api.test/api/health"), {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, database: false, payments: false, webhook: false });
  });
});
