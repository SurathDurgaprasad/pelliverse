// Package order flow for /pricing. Same rule as gifts: the browser never decides that a payment
// succeeded. It forwards Razorpay's response, and only the server's "paid" answer counts.

const PHONE_RE = /^\+?[0-9 ()-]{6,20}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Client-side copy of the server rules (worker/src/validation.ts validatePackageOrder). */
export function validateOrderForm(f) {
  const errors = {};
  const name = (f.name ?? "").trim();
  const phone = (f.phone ?? "").trim();
  const email = (f.email ?? "").trim();
  if (!f.package) errors.package = "Choose a package.";
  if (!name) errors.name = "Enter your name.";
  else if (name.length > 80) errors.name = "Use at most 80 characters.";
  if (!phone) errors.phone = "Enter your WhatsApp number.";
  else if (!PHONE_RE.test(phone) || (phone.match(/\d/g) ?? []).length < 6) errors.phone = "Enter a valid WhatsApp number.";
  if (email && (email.length > 120 || !EMAIL_RE.test(email))) errors.email = "Enter a valid email address, or leave it empty.";
  if (f.wedding_date && !/^\d{4}-\d{2}-\d{2}$/.test(f.wedding_date)) errors.wedding_date = "Pick the wedding date.";
  if ((f.note ?? "").trim().length > 500) errors.note = "Use at most 500 characters.";
  return errors;
}

export function toOrderPayload(f) {
  return {
    package: f.package,
    name: (f.name ?? "").trim(),
    phone: (f.phone ?? "").trim(),
    email: (f.email ?? "").trim() || null,
    wedding_date: f.wedding_date || null,
    note: (f.note ?? "").trim() || null,
  };
}

/**
 * deps.api.post(path, body) -> { ok, status, data }
 * deps.openCheckout(options) -> Razorpay response, or null if closed.
 * Returns { state: "paid" | "cancelled" | "failed" | "unavailable" | "invalid", message?, fields? }
 */
export async function startOrder({ api, openCheckout, form }) {
  const errors = validateOrderForm(form);
  if (Object.keys(errors).length) return { state: "invalid", fields: errors };

  const order = await api.post("/api/order", toOrderPayload(form));
  if (!order.ok) {
    if (order.status === 503) return { state: "unavailable" };
    if (order.status === 400 && order.data?.fields) return { state: "invalid", fields: order.data.fields };
    return { state: "failed", message: "We could not start the payment. Please try again." };
  }

  const { order_id, amount_paise, currency, key_id, package: pkg } = order.data;
  const resp = await openCheckout({
    key: key_id,
    order_id,
    amount: amount_paise,
    currency,
    name: "PelliVerse",
    description: `${pkg?.name ?? "Invitation"} package`,
    prefill: { name: form.name, contact: form.phone, email: form.email || undefined },
  });
  if (!resp) return { state: "cancelled" };

  const verify = await api.post("/api/order/verify", {
    razorpay_order_id: resp.razorpay_order_id,
    razorpay_payment_id: resp.razorpay_payment_id,
    razorpay_signature: resp.razorpay_signature,
  });
  if (verify.ok && verify.data?.status === "paid") return { state: "paid", orderId: order_id };
  return {
    state: "failed",
    message: "We could not confirm this payment. If money left your account, contact us and we will check.",
  };
}
