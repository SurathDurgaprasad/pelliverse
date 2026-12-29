// Razorpay helpers: server-side signature verification and an injectable order client.
// The client NEVER decides whether a payment is genuine; only verifyPaymentSignature does.

const encoder = new TextEncoder();

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time comparison: always walks the full length; length mismatch returns false. */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  // Compare against a same-length buffer even on length mismatch so timing does not depend on content.
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "missing_secret" | "malformed_signature" | "signature_mismatch" };

export async function verifyPaymentSignature(input: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret: string | undefined;
}): Promise<VerifyResult> {
  if (!input.secret) return { ok: false, reason: "missing_secret" };
  if (!/^[0-9a-fA-F]{64}$/.test(input.signature)) return { ok: false, reason: "malformed_signature" };
  const expected = await hmacSha256Hex(input.secret, `${input.orderId}|${input.paymentId}`);
  return timingSafeEqualHex(expected, input.signature.toLowerCase())
    ? { ok: true }
    : { ok: false, reason: "signature_mismatch" };
}

/**
 * Razorpay webhook signature: HMAC-SHA256 of the raw request body with the webhook secret,
 * sent hex-encoded in the X-Razorpay-Signature header. Fails closed without a secret.
 */
export async function verifyWebhookSignature(input: {
  rawBody: string;
  signature: string | null;
  secret: string | undefined;
}): Promise<VerifyResult> {
  if (!input.secret) return { ok: false, reason: "missing_secret" };
  if (!input.signature || !/^[0-9a-fA-F]{64}$/.test(input.signature)) return { ok: false, reason: "malformed_signature" };
  const expected = await hmacSha256Hex(input.secret, input.rawBody);
  return timingSafeEqualHex(expected, input.signature.toLowerCase())
    ? { ok: true }
    : { ok: false, reason: "signature_mismatch" };
}

export interface RazorpayOrder {
  id: string;
  amount: number; // paise
  currency: string;
  receipt: string;
}

export interface RazorpayClient {
  createOrder(input: { amountPaise: number; currency: "INR"; receipt: string; notes?: Record<string, string> }): Promise<RazorpayOrder>;
}

/** Real client (used only in production). Tests inject a fake fetch or a fake client; no real calls. */
export function createRazorpayClient(opts: {
  keyId: string;
  keySecret: string;
  fetch: typeof fetch;
  baseUrl?: string;
}): RazorpayClient {
  const base = opts.baseUrl ?? "https://api.razorpay.com";
  return {
    async createOrder(input) {
      const res = await opts.fetch(`${base}/v1/orders`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Basic " + btoa(`${opts.keyId}:${opts.keySecret}`),
        },
        body: JSON.stringify({
          amount: input.amountPaise,
          currency: input.currency,
          receipt: input.receipt,
          notes: input.notes ?? {},
        }),
      });
      if (!res.ok) throw new Error(`razorpay_order_failed_${res.status}`);
      const body = (await res.json()) as RazorpayOrder;
      if (!body || typeof body.id !== "string") throw new Error("razorpay_order_bad_response");
      return { id: body.id, amount: body.amount, currency: body.currency, receipt: body.receipt };
    },
  };
}
