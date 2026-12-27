import { describe, it, expect } from "vitest";
import { startGift } from "../js/gift.js";

function fakeApi(responses) {
  const calls = [];
  return {
    calls,
    async post(path, body) {
      calls.push({ path, body });
      const r = responses[path];
      return typeof r === "function" ? r(body) : r;
    },
  };
}

describe("startGift (client flow; the server decides if a payment is real)", () => {
  it("creates an order, opens checkout, and forwards Razorpay's response to /api/gift/verify", async () => {
    const api = fakeApi({
      "/api/gift/order": { ok: true, status: 200, data: { order_id: "order_1", amount_paise: 51600, currency: "INR", key_id: "rzp_test_k" } },
      "/api/gift/verify": { ok: true, status: 200, data: { status: "paid", order_id: "order_1" } },
    });
    let opened;
    const openCheckout = async (opts) => {
      opened = opts;
      return { razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: "f".repeat(64) };
    };
    const result = await startGift({ api, openCheckout, token: "tok", amount: 516, name: "Guest" });
    expect(opened).toMatchObject({ key: "rzp_test_k", order_id: "order_1", amount: 51600, currency: "INR" });
    expect(api.calls[1]).toEqual({
      path: "/api/gift/verify",
      body: { razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: "f".repeat(64) },
    });
    expect(result).toEqual({ state: "paid" });
  });

  it("reports failure when the server rejects the signature, even though checkout 'succeeded'", async () => {
    const api = fakeApi({
      "/api/gift/order": { ok: true, status: 200, data: { order_id: "order_1", amount_paise: 51600, currency: "INR", key_id: "k" } },
      "/api/gift/verify": { ok: false, status: 400, data: { error: "invalid_signature" } },
    });
    const openCheckout = async () => ({ razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: "0".repeat(64) });
    expect(await startGift({ api, openCheckout, token: "tok", amount: 516 })).toEqual({ state: "failed", error: "gift.err_verify" });
  });

  it("does not call verify when the guest closes checkout", async () => {
    const api = fakeApi({
      "/api/gift/order": { ok: true, status: 200, data: { order_id: "o", amount_paise: 50100, currency: "INR", key_id: "k" } },
    });
    const r = await startGift({ api, openCheckout: async () => null, token: "tok", amount: 501 });
    expect(r).toEqual({ state: "cancelled" });
    expect(api.calls).toHaveLength(1);
  });

  it("rejects an out-of-range amount before calling the API", async () => {
    const api = fakeApi({});
    expect(await startGift({ api, openCheckout: async () => null, token: "tok", amount: 50 })).toEqual({ state: "failed", error: "gift.err_amount" });
    expect(api.calls).toHaveLength(0);
  });

  it("shows a 'not configured' message when the server returns 503", async () => {
    const api = fakeApi({ "/api/gift/order": { ok: false, status: 503, data: { error: "payments_not_configured" } } });
    expect(await startGift({ api, openCheckout: async () => null, token: "tok", amount: 516 })).toEqual({
      state: "failed", error: "gift.err_unavailable",
    });
  });
});
