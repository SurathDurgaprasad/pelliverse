import { describe, it, expect } from "vitest";
import { verifyPaymentSignature, timingSafeEqualHex, hmacSha256Hex } from "../src/razorpay.ts";

const SECRET = "test_secret_not_real";
const ORDER = "order_TEST000001";
const PAYMENT = "pay_TEST000001";

describe("hmacSha256Hex", () => {
  it("matches a known HMAC-SHA256 vector (RFC 4231 test case 2)", async () => {
    const hex = await hmacSha256Hex("Jefe", "what do ya want for nothing?");
    expect(hex).toBe("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
  });
});

describe("timingSafeEqualHex", () => {
  it("is true for equal strings", () => {
    expect(timingSafeEqualHex("abcd12", "abcd12")).toBe(true);
  });
  it("is false for different strings of equal length", () => {
    expect(timingSafeEqualHex("abcd12", "abcd13")).toBe(false);
  });
  it("is false for different lengths", () => {
    expect(timingSafeEqualHex("abcd", "abcd12")).toBe(false);
  });
});

describe("verifyPaymentSignature", () => {
  it("accepts a valid signature of order_id|payment_id", async () => {
    const sig = await hmacSha256Hex(SECRET, `${ORDER}|${PAYMENT}`);
    const r = await verifyPaymentSignature({ orderId: ORDER, paymentId: PAYMENT, signature: sig, secret: SECRET });
    expect(r).toEqual({ ok: true });
  });

  it("accepts an upper-case hex signature", async () => {
    const sig = (await hmacSha256Hex(SECRET, `${ORDER}|${PAYMENT}`)).toUpperCase();
    const r = await verifyPaymentSignature({ orderId: ORDER, paymentId: PAYMENT, signature: sig, secret: SECRET });
    expect(r.ok).toBe(true);
  });

  it("rejects a tampered signature", async () => {
    const sig = await hmacSha256Hex(SECRET, `${ORDER}|${PAYMENT}`);
    const tampered = (sig[0] === "a" ? "b" : "a") + sig.slice(1);
    const r = await verifyPaymentSignature({ orderId: ORDER, paymentId: PAYMENT, signature: tampered, secret: SECRET });
    expect(r).toEqual({ ok: false, reason: "signature_mismatch" });
  });

  it("rejects a signature made for a different order id", async () => {
    const sig = await hmacSha256Hex(SECRET, `order_OTHER00002|${PAYMENT}`);
    const r = await verifyPaymentSignature({ orderId: ORDER, paymentId: PAYMENT, signature: sig, secret: SECRET });
    expect(r).toEqual({ ok: false, reason: "signature_mismatch" });
  });

  it("rejects a signature made with a different secret", async () => {
    const sig = await hmacSha256Hex("some_other_secret", `${ORDER}|${PAYMENT}`);
    const r = await verifyPaymentSignature({ orderId: ORDER, paymentId: PAYMENT, signature: sig, secret: SECRET });
    expect(r.ok).toBe(false);
  });

  it("fails closed when the secret is missing", async () => {
    const sig = await hmacSha256Hex(SECRET, `${ORDER}|${PAYMENT}`);
    for (const secret of [undefined, ""]) {
      const r = await verifyPaymentSignature({ orderId: ORDER, paymentId: PAYMENT, signature: sig, secret });
      expect(r).toEqual({ ok: false, reason: "missing_secret" });
    }
  });

  it("rejects a non-hex or wrong-length signature", async () => {
    for (const signature of ["", "zz", "not-a-signature", "a".repeat(63)]) {
      const r = await verifyPaymentSignature({ orderId: ORDER, paymentId: PAYMENT, signature, secret: SECRET });
      expect(r).toEqual({ ok: false, reason: "malformed_signature" });
    }
  });
});
