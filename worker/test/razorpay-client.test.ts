import { describe, it, expect } from "vitest";
import { createRazorpayClient } from "../src/razorpay.ts";

describe("createRazorpayClient (with an injected fake fetch, no network)", () => {
  it("POSTs to /v1/orders with basic auth and amount in paise", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "order_FAKE1", amount: 50000, currency: "INR", receipt: "r1" }), { status: 200 });
    }) as unknown as typeof fetch;
    const client = createRazorpayClient({ keyId: "rzp_test_x", keySecret: "s3cret", fetch: fakeFetch });
    const order = await client.createOrder({ amountPaise: 50000, currency: "INR", receipt: "r1" });
    expect(order.id).toBe("order_FAKE1");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.razorpay.com/v1/orders");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Basic " + btoa("rzp_test_x:s3cret"));
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ amount: 50000, currency: "INR", receipt: "r1" });
  });

  it("throws when Razorpay responds with an error status", async () => {
    const fakeFetch = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    const client = createRazorpayClient({ keyId: "k", keySecret: "s", fetch: fakeFetch });
    await expect(client.createOrder({ amountPaise: 100, currency: "INR", receipt: "r" })).rejects.toThrow("razorpay_order_failed_401");
  });
});
