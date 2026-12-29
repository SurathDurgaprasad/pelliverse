import { describe, it, expect, beforeEach, vi } from "vitest";
import { createApp, type AppEnv } from "../src/app.ts";
import { hmacSha256Hex } from "../src/razorpay.ts";
import { MemoryStore, FakeRazorpay, sampleFixture, TOKENS } from "./fakes/memory-store.ts";

const SECRET = "unit_test_secret";
const ORIGIN = "http://localhost:8787";
let store: MemoryStore;
let rzp: FakeRazorpay;
let env: AppEnv;
let app: (req: Request) => Promise<Response>;

beforeEach(() => {
  store = new MemoryStore(sampleFixture());
  rzp = new FakeRazorpay();
  env = { RAZORPAY_KEY_ID: "rzp_test_dummy", RAZORPAY_KEY_SECRET: SECRET, ALLOWED_ORIGINS: ORIGIN };
  app = createApp({ store, razorpay: rzp, env });
});

const get = (path: string, headers: Record<string, string> = {}) => app(new Request(`https://api.test${path}`, { headers }));
const post = (path: string, body: unknown) =>
  app(
    new Request(`https://api.test${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("GET /api/invite/:token", () => {
  it("returns the guest's name, allowed count and only their events", async () => {
    const res = await get(`/api/invite/${TOKENS.ravi}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.guest).toEqual({ display_name: "Ravi Teja", allowed_count: 1 });
    expect(body.events.map((e: { kind: string }) => e.kind)).toEqual(["reception"]);
    expect(body.wedding.bride_name).toBe("Sravya");
    expect(body.rsvp).toBeNull();
  });

  it("does not leak the token or internal ids", async () => {
    const text = await (await get(`/api/invite/${TOKENS.lakshmi}`)).text();
    expect(text).not.toContain(TOKENS.lakshmi);
    expect(text).not.toContain("g-lakshmi");
  });

  it("returns 404 for an unknown but well-formed token", async () => {
    const res = await get(`/api/invite/${"A".repeat(32)}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "invite_not_found" });
  });

  it("returns 404 for a malformed token without touching the store", async () => {
    let called = false;
    store.getGuestByToken = async () => {
      called = true;
      return null;
    };
    const res = await get(`/api/invite/short`);
    expect(res.status).toBe(404);
    expect(called).toBe(false);
  });

  it("includes an existing RSVP so the form can be pre-filled", async () => {
    await post("/api/rsvp", { token: TOKENS.lakshmi, attending: true, headcount: 3, meal: "veg", message: "" });
    const body = (await (await get(`/api/invite/${TOKENS.lakshmi}`)).json()) as any;
    expect(body.rsvp).toMatchObject({ attending: true, headcount: 3, meal: "veg" });
  });

  it("sets no-store caching and CORS for allowed origins", async () => {
    const res = await get(`/api/invite/${TOKENS.ravi}`, { origin: ORIGIN });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const other = await get(`/api/invite/${TOKENS.ravi}`, { origin: "https://evil.example.com" });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("POST /api/rsvp", () => {
  it("stores a valid RSVP", async () => {
    const res = await post("/api/rsvp", { token: TOKENS.lakshmi, attending: true, headcount: 4, meal: "non_veg", message: " See you! " });
    expect(res.status).toBe(200);
    expect(store.rsvps.get("g-lakshmi")).toMatchObject({ attending: true, headcount: 4, meal: "non_veg", message: "See you!" });
  });

  it("rejects a headcount above the guest's allowed_count (server-side cap)", async () => {
    const res = await post("/api/rsvp", { token: TOKENS.ravi, attending: true, headcount: 2, meal: "veg" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "validation_failed", fields: { headcount: "exceeds_allowed" } });
    expect(store.rsvps.size).toBe(0);
  });

  it("stores a decline with headcount 0", async () => {
    const res = await post("/api/rsvp", { token: TOKENS.ravi, attending: false });
    expect(res.status).toBe(200);
    expect(store.rsvps.get("g-ravi")).toMatchObject({ attending: false, headcount: 0, meal: null });
  });

  it("updates (not duplicates) an existing RSVP", async () => {
    await post("/api/rsvp", { token: TOKENS.lakshmi, attending: true, headcount: 2, meal: "veg" });
    await post("/api/rsvp", { token: TOKENS.lakshmi, attending: false });
    expect(store.rsvps.size).toBe(1);
    expect(store.rsvps.get("g-lakshmi")?.attending).toBe(false);
  });

  it("returns 404 for an unknown token and 400 for invalid JSON", async () => {
    expect((await post("/api/rsvp", { token: "B".repeat(32), attending: false })).status).toBe(404);
    const bad = await post("/api/rsvp", "{not json");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "invalid_json" });
  });
});

describe("POST /api/gift/order", () => {
  it("creates an order via the injected client and records it as 'created'", async () => {
    const res = await post("/api/gift/order", { token: TOKENS.lakshmi, amount: 1116 });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toEqual({ order_id: "order_FAKE000001", amount_paise: 111600, currency: "INR", key_id: "rzp_test_dummy" });
    expect(rzp.orders[0].amountPaise).toBe(111600);
    expect(store.gifts.get("order_FAKE000001")).toMatchObject({ status: "created", guest_id: "g-lakshmi", amount_paise: 111600 });
  });

  it("never returns the key secret", async () => {
    const text = await (await post("/api/gift/order", { token: TOKENS.lakshmi, amount: 516 })).text();
    expect(text).not.toContain(SECRET);
  });

  it("rejects invalid amounts and unknown guests", async () => {
    expect((await post("/api/gift/order", { token: TOKENS.lakshmi, amount: 50 })).status).toBe(400);
    expect((await post("/api/gift/order", { token: "C".repeat(32), amount: 516 })).status).toBe(404);
    expect(rzp.orders).toHaveLength(0);
  });

  it("returns 503 when Razorpay keys are not configured", async () => {
    app = createApp({ store, razorpay: rzp, env: { ...env, RAZORPAY_KEY_ID: undefined } });
    const res = await post("/api/gift/order", { token: TOKENS.lakshmi, amount: 516 });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "payments_not_configured" });
  });

  it("returns 502 when the order client fails", async () => {
    rzp.fail = true;
    const res = await post("/api/gift/order", { token: TOKENS.lakshmi, amount: 516 });
    expect(res.status).toBe(502);
    expect(store.gifts.size).toBe(0);
  });
});

describe("POST /api/gift/verify", () => {
  async function makeOrder(token = TOKENS.lakshmi) {
    return ((await (await post("/api/gift/order", { token, amount: 2116 })).json()) as any).order_id as string;
  }
  const verify = (o: string, p: string, s: string) =>
    post("/api/gift/verify", { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: s });

  it("marks the payment paid only for a valid server-side signature", async () => {
    const orderId = await makeOrder();
    const sig = await hmacSha256Hex(SECRET, `${orderId}|pay_GOOD0001`);
    const res = await verify(orderId, "pay_GOOD0001", sig);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "paid", order_id: orderId });
    expect(store.gifts.get(orderId)).toMatchObject({ status: "paid", razorpay_payment_id: "pay_GOOD0001" });
  });

  it("rejects a tampered signature and leaves the payment 'created'", async () => {
    const orderId = await makeOrder();
    const sig = await hmacSha256Hex(SECRET, `${orderId}|pay_GOOD0001`);
    const res = await verify(orderId, "pay_GOOD0001", sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_signature" });
    expect(store.gifts.get(orderId)?.status).toBe("created");
  });

  it("rejects a signature that was issued for a different (wrong) order id", async () => {
    const orderA = await makeOrder();
    const orderB = await makeOrder();
    const sigForA = await hmacSha256Hex(SECRET, `${orderA}|pay_X0001`);
    const res = await verify(orderB, "pay_X0001", sigForA);
    expect(res.status).toBe(400);
    expect(store.gifts.get(orderA)?.status).toBe("created");
    expect(store.gifts.get(orderB)?.status).toBe("created");
  });

  it("returns 404 for an order id the server never created", async () => {
    const sig = await hmacSha256Hex(SECRET, `order_NOTOURS|pay_X`);
    const res = await verify("order_NOTOURS", "pay_X", sig);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown_order" });
  });

  it("fails closed with 503 when RAZORPAY_KEY_SECRET is missing", async () => {
    const orderId = await makeOrder();
    const sig = await hmacSha256Hex(SECRET, `${orderId}|pay_GOOD0001`);
    app = createApp({ store, razorpay: rzp, env: { ...env, RAZORPAY_KEY_SECRET: undefined } });
    const res = await verify(orderId, "pay_GOOD0001", sig);
    expect(res.status).toBe(503);
    expect(store.gifts.get(orderId)?.status).toBe("created");
  });

  it("ignores any client-sent 'status: paid' field", async () => {
    const orderId = await makeOrder();
    const res = await post("/api/gift/verify", {
      razorpay_order_id: orderId,
      razorpay_payment_id: "pay_Z",
      razorpay_signature: "0".repeat(64),
      status: "paid",
      verified: true,
    });
    expect(res.status).toBe(400);
    expect(store.gifts.get(orderId)?.status).toBe("created");
  });

  it("is idempotent for the same payment and rejects a second, different payment", async () => {
    const orderId = await makeOrder();
    const sig1 = await hmacSha256Hex(SECRET, `${orderId}|pay_ONE`);
    expect((await verify(orderId, "pay_ONE", sig1)).status).toBe(200);
    expect((await verify(orderId, "pay_ONE", sig1)).status).toBe(200);
    const sig2 = await hmacSha256Hex(SECRET, `${orderId}|pay_TWO`);
    expect((await verify(orderId, "pay_TWO", sig2)).status).toBe(409);
    expect(store.gifts.get(orderId)?.razorpay_payment_id).toBe("pay_ONE");
  });

  it("rejects missing fields with 400", async () => {
    const res = await post("/api/gift/verify", { razorpay_order_id: "order_x" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "missing_fields" });
  });
});

describe("routing", () => {
  it("404s unknown routes, 405s wrong methods, answers CORS preflight", async () => {
    expect((await get("/api/nope")).status).toBe(404);
    expect((await get("/api/rsvp")).status).toBe(405);
    const pre = await app(new Request("https://api.test/api/rsvp", { method: "OPTIONS", headers: { origin: ORIGIN } }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-methods")).toContain("POST");
  });

  it("returns 500 JSON (no stack) when the store throws", async () => {
    store.getGuestByToken = async () => {
      throw new Error("db exploded: secret connection string");
    };
    const logged: unknown[][] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      logged.push(args);
    });
    try {
      const res = await get(`/api/invite/${TOKENS.ravi}`);
      expect(res.status).toBe(500);
      expect(await res.text()).toBe(JSON.stringify({ error: "internal_error" }));
      // the log carries only the error class name, never the message (which may hold secrets)
      expect(JSON.stringify(logged)).not.toContain("secret connection string");
    } finally {
      spy.mockRestore();
    }
  });
});
