// Gift flow. The browser never decides that a payment succeeded: it forwards Razorpay's
// response to the server, and only the server's "paid" answer is shown as success.
export const GIFT_MIN = 101;
export const GIFT_MAX = 100000;

/**
 * deps.api.post(path, body) -> { ok, status, data }
 * deps.openCheckout(options) -> Razorpay response object, or null if the guest closed it.
 * Returns { state: "paid" | "cancelled" | "failed", error?: i18nKey }
 */
export async function startGift({ api, openCheckout, token, amount, name }) {
  if (!Number.isInteger(amount) || amount < GIFT_MIN || amount > GIFT_MAX) return { state: "failed", error: "gift.err_amount" };

  const order = await api.post("/api/gift/order", { token, amount });
  if (!order.ok) return { state: "failed", error: order.status === 503 ? "gift.err_unavailable" : "gift.err_order" };

  const { order_id, amount_paise, currency, key_id } = order.data;
  const resp = await openCheckout({ key: key_id, order_id, amount: amount_paise, currency, name: "Sravya & Kiran", prefill: { name } });
  if (!resp) return { state: "cancelled" };

  const verify = await api.post("/api/gift/verify", {
    razorpay_order_id: resp.razorpay_order_id,
    razorpay_payment_id: resp.razorpay_payment_id,
    razorpay_signature: resp.razorpay_signature,
  });
  if (verify.ok && verify.data && verify.data.status === "paid") return { state: "paid" };
  return { state: "failed", error: "gift.err_verify" };
}
