// Local-only dev server: serves web/ and runs the Worker app in-process against the in-memory fake
// store and a fake Razorpay client. No Supabase, no Razorpay, no network. Stop with Ctrl+C.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createApp } from "../worker/src/app.ts";
import { hmacSha256Hex } from "../worker/src/razorpay.ts";
import { MemoryStore, FakeRazorpay, sampleFixture, TOKENS } from "../worker/test/fakes/memory-store.ts";

const PORT = Number(process.env.PORT ?? 8787);
const ORIGIN = `http://localhost:${PORT}`;
const devSecret = randomBytes(24).toString("hex"); // throwaway per run; never a real key
const env = { RAZORPAY_KEY_ID: "rzp_test_localdev", RAZORPAY_KEY_SECRET: devSecret, ALLOWED_ORIGINS: ORIGIN };
const store = new MemoryStore(sampleFixture());
const app = createApp({ store, razorpay: new FakeRazorpay(), env });
const WEB = fileURLToPath(new URL("../web/", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

const MOCK_CHECKOUT = `
window.Razorpay = function (opts) {
  return {
    on() {},
    async open() {
      const ok = window.confirm("MOCK Razorpay (local dev)\nPay Rs " + opts.amount / 100 + "?\nOK = pay, Cancel = close");
      if (!ok) return opts.modal && opts.modal.ondismiss && opts.modal.ondismiss();
      const tamper = new URLSearchParams(location.search).has("tamper");
      const r = await fetch("/dev/mock-sign?order_id=" + encodeURIComponent(opts.order_id) + (tamper ? "&tamper=1" : ""));
      opts.handler(await r.json());
    },
  };
};`;

async function toWebRequest(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  return new Request(ORIGIN + req.url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);
  try {
    if (url.pathname.startsWith("/api/")) {
      const r = await app(await toWebRequest(req));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (url.pathname === "/dev/mock-checkout.js") {
      res.writeHead(200, { "content-type": "text/javascript" });
      return res.end(MOCK_CHECKOUT);
    }
    if (url.pathname === "/dev/mock-sign") {
      // Plays the role of Razorpay: signs order_id|payment_id. Only exists in this dev server.
      const orderId = url.searchParams.get("order_id") ?? "";
      const paymentId = "pay_DEV" + randomBytes(5).toString("hex");
      let sig = await hmacSha256Hex(devSecret, `${orderId}|${paymentId}`);
      if (url.searchParams.has("tamper")) sig = (sig[0] === "a" ? "b" : "a") + sig.slice(1);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sig }));
    }
    let path = url.pathname === "/" || /^\/i\/[^/]+\/?$/.test(url.pathname) ? "/index.html" : url.pathname;
    if (/^\/pricing\/?$/.test(path)) path = "/pricing.html";
    const file = normalize(join(WEB, decodeURIComponent(path)));
    if (!file.startsWith(normalize(WEB))) { res.writeHead(403); return res.end(); }
    let data = await readFile(file);
    if (path.endsWith(".html")) {
      data = Buffer.from(String(data).replace("https://checkout.razorpay.com/v1/checkout.js", "/dev/mock-checkout.js").replace(
        '<link href="https://fonts.googleapis.com', process.env.OFFLINE ? '<link data-offline href="about:blank' : '<link href="https://fonts.googleapis.com'));
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch (e) {
    res.writeHead(e?.code === "ENOENT" ? 404 : 500, { "content-type": "text/plain" });
    res.end(e?.code === "ENOENT" ? "not found" : "error");
  }
});

server.listen(PORT, () => {
  console.log(`pelliverse dev server on ${ORIGIN} (in-memory data, mock payments)`);
  console.log(`  public page:      ${ORIGIN}/`);
  console.log(`  packages + order: ${ORIGIN}/pricing`);
  for (const [name, tok] of Object.entries(TOKENS)) console.log(`  guest (${name}):  ${ORIGIN}/i/${tok}`);
  console.log(`  add ?tamper=1 to a guest link to simulate a forged payment signature`);
});
