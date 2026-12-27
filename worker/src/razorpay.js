// Razorpay: create orders on the server and verify both signature types.
// Docs: Orders API (POST /v1/orders), checkout signature = HMAC_SHA256(order_id|payment_id, key_secret),
// webhook signature = HMAC_SHA256(raw_body, webhook_secret) in the X-Razorpay-Signature header.
import { HttpError } from './http.js';
import { hmacHex, safeEqual } from './crypto.js';

export async function createOrder(env, { amountPaise, receipt, notes }, fetchImpl = fetch) {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) throw new HttpError(503, 'Payments are not configured yet.');
  const res = await fetchImpl('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Basic ' + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`) },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes })
  });
  if (!res.ok) {
    console.error('razorpay order', res.status, (await res.text().catch(() => '')).slice(0, 300));
    throw new HttpError(502, 'The payment service did not answer. Please try again.');
  }
  return res.json();
}

export async function verifyPayment(env, { orderId, paymentId, signature }) {
  if (!orderId || !paymentId || !signature) return false;
  return safeEqual(await hmacHex(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature);
}

export async function verifyWebhook(env, rawBody, signature) {
  if (!env.RAZORPAY_WEBHOOK_SECRET || !signature) return false;
  return safeEqual(await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);
}
