import { describe, it, expect } from "vitest";
import { startOrder, validateOrderForm, toOrderPayload } from "../js/order.js";
import { validatePackageOrder } from "../../worker/src/validation.ts";

const FORM = { package: "premium", name: " Sample Customer ", phone: "+91 90000 00011", email: "", wedding_date: "2027-02-13", note: "" };

function fakeApi(responses) {
  const calls = [];
  return {
    calls,
    async post(path, body) {
      calls.push({ path, body });
      return responses[path];
    },
  };
}
const checkoutOk = async () => ({ razorpay_order_id: "order_1", razorpay_payment_id: "pay_1", razorpay_signature: "f".repeat(64) });
const ORDER_OK = { ok: true, status: 200, data: { order_id: "order_1", amount_paise: 149900, currency: "INR", key_id: "rzp_test_k", package: { id: "premium", name: "Premium" } } };

describe("order form validation mirrors the server", () => {
  const cases = [
    FORM,
    { ...FORM, name: "" },
    { ...FORM, phone: "abc" },
    { ...FORM, phone: "" },
    { ...FORM, email: "x@" },
    { ...FORM, email: "a@example.com" },
    { ...FORM, note: "n".repeat(501) },
    { ...FORM, package: "" },
  ];
  for (const c of cases) {
    it(`agrees with validatePackageOrder for ${JSON.stringify(c).slice(0, 70)}`, () => {
      const client = Object.keys(validateOrderForm(c)).sort();
      const server = validatePackageOrder(toOrderPayload(c));
      expect(client).toEqual(server.ok ? [] : Object.keys(server.errors).sort());
    });
  }
});

describe("startOrder (the server decides whether a payment is real)", () => {
  it("sends the trimmed payload, opens checkout with the server's order, and forwards the response", async () => {
    const api = fakeApi({ "/api/order": ORDER_OK, "/api/order/verify": { ok: true, status: 200, data: { status: "paid", order_id: "order_1" } } });
    let opened;
    const result = await startOrder({ api, openCheckout: async (o) => { opened = o; return checkoutOk(); }, form: FORM });
    expect(api.calls[0]).toEqual({ path: "/api/order", body: { package: "premium", name: "Sample Customer", phone: "+91 90000 00011", email: null, wedding_date: "2027-02-13", note: null } });
    expect(opened).toMatchObject({ key: "rzp_test_k", order_id: "order_1", amount: 149900, currency: "INR", description: "Premium package" });
    expect(api.calls[1].path).toBe("/api/order/verify");
    expect(result).toEqual({ state: "paid", orderId: "order_1" });
  });
  it("reports failure when the server rejects the signature even though checkout 'succeeded'", async () => {
    const api = fakeApi({ "/api/order": ORDER_OK, "/api/order/verify": { ok: false, status: 400, data: { error: "invalid_signature" } } });
    expect((await startOrder({ api, openCheckout: checkoutOk, form: FORM })).state).toBe("failed");
  });
  it("never calls verify when the customer closes checkout", async () => {
    const api = fakeApi({ "/api/order": ORDER_OK });
    expect(await startOrder({ api, openCheckout: async () => null, form: FORM })).toEqual({ state: "cancelled" });
    expect(api.calls).toHaveLength(1);
  });
  it("stops before any request on invalid input, and reports 503 as unavailable", async () => {
    const api = fakeApi({ "/api/order": { ok: false, status: 503, data: { error: "payments_not_configured" } } });
    expect((await startOrder({ api, openCheckout: checkoutOk, form: { ...FORM, phone: "" } })).state).toBe("invalid");
    expect(api.calls).toHaveLength(0);
    expect(await startOrder({ api, openCheckout: checkoutOk, form: FORM })).toEqual({ state: "unavailable" });
  });
});
