// Loads Razorpay Checkout on demand and wraps it in a promise.
// Resolves with Razorpay's response object, or null if the guest closes the window.
let loading;
function load() {
  if (window.Razorpay) return Promise.resolve();
  const src = document.querySelector('meta[name="pelliverse-checkout"]')?.content;
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => { loading = undefined; reject(new Error("checkout_load_failed")); };
    document.head.append(s);
  });
  return loading;
}

export async function openCheckout(options) {
  await load();
  return new Promise((resolve) => {
    const rzp = new window.Razorpay({
      ...options,
      theme: { color: "#a3122a" },
      handler: (resp) => resolve(resp),
      modal: { ondismiss: () => resolve(null) },
    });
    rzp.on?.("payment.failed", () => resolve(null));
    rzp.open();
  });
}
