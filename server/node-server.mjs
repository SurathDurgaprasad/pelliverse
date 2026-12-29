// Plain Node HTTP server for PelliVerse: serves the static site in web/ and runs the same API handler
// as the Cloudflare Worker (worker/src/app.ts). No npm packages needed: Node 22.18+ runs the .ts files
// directly (type stripping). Used by the Hugging Face Space (Dockerfile), `npm start` and the dev server.
//
// Data: with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set, guests and RSVPs live in Supabase.
// Without them the server runs in demo mode with the made-up sample wedding in memory (RSVPs are kept
// until the process restarts, which on a free Space happens often).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createApp } from "../worker/src/app.ts";
import { MemoryStore, sampleFixture, TOKENS } from "../worker/src/memory-store.ts";
import { SupabaseStore } from "../worker/src/supabase-store.ts";

export const DEFAULT_ORIGINS = [
  "https://surathdurgaprasad.github.io",
  "http://localhost:8787",
  "http://localhost:7860",
  "http://localhost:5173",
  "http://127.0.0.1:8787",
];

const WEB = fileURLToPath(new URL("../web/", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};
const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  // Hugging Face shows a Space inside a frame on huggingface.co, so framing is allowed there only.
  "content-security-policy": "frame-ancestors 'self' https://huggingface.co",
};

/** Store and env from process.env. Never logs a key or URL. */
export function appFromEnv(env = process.env) {
  const origins = env.ALLOWED_ORIGINS?.trim() ? env.ALLOWED_ORIGINS : DEFAULT_ORIGINS.join(",");
  const supabase = Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
  const store = supabase
    ? new SupabaseStore({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY, fetch: fetch.bind(globalThis) })
    : new MemoryStore(sampleFixture());
  return { app: createApp({ store, env: { ALLOWED_ORIGINS: origins }, databaseConfigured: supabase }), mode: supabase ? "supabase" : "demo" };
}

async function toWebRequest(req, origin) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  return new Request(origin + req.url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body });
}

/**
 * opts.app: (Request) => Promise<Response>; opts.offline: skip the Google Fonts link (local only).
 * Guest links /i/<token> redirect to ./?i=<token>, so every page can use relative asset paths and work
 * the same on GitHub Pages under /<repo>/.
 */
export function createNodeServer({ app, offline = false }) {
  return createServer(async (req, res) => {
    const origin = `http://${req.headers.host ?? "localhost"}`;
    const url = new URL(req.url, origin);
    try {
      if (url.pathname.startsWith("/api/")) {
        const r = await app(await toWebRequest(req, origin));
        res.writeHead(r.status, Object.fromEntries(r.headers));
        return res.end(Buffer.from(await r.arrayBuffer()));
      }
      const guest = /^\/i\/([A-Za-z0-9_-]{32})\/?$/.exec(url.pathname);
      if (guest) {
        res.writeHead(302, { location: `/?i=${guest[1]}`, ...SECURITY_HEADERS });
        return res.end();
      }
      let path = url.pathname === "/" ? "/index.html" : url.pathname;
      if (/^\/(make|pricing)\/?$/.test(path)) path = "/make.html";
      const file = normalize(join(WEB, decodeURIComponent(path)));
      if (!file.startsWith(normalize(WEB)) || file.split(sep).includes("test")) {
        res.writeHead(404, { "content-type": "text/plain" });
        return res.end("not found");
      }
      let data = await readFile(file);
      if (offline && path.endsWith(".html")) {
        data = Buffer.from(String(data).replace('<link href="https://fonts.googleapis.com', '<link data-offline href="about:blank'));
      }
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", ...SECURITY_HEADERS });
      res.end(req.method === "HEAD" ? undefined : data);
    } catch (e) {
      const missing = e?.code === "ENOENT" || e?.code === "EISDIR";
      res.writeHead(missing ? 404 : 500, { "content-type": "text/plain" });
      res.end(missing ? "not found" : "error");
    }
  });
}

// `node server/node-server.mjs` (Hugging Face Space, `npm start`)
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.PORT ?? 7860);
  const { app, mode } = appFromEnv();
  createNodeServer({ app }).listen(port, "0.0.0.0", () => {
    console.log(`pelliverse listening on port ${port} (${mode === "demo" ? "demo mode: sample wedding in memory" : "Supabase"})`);
    if (mode === "demo") for (const [name, tok] of Object.entries(TOKENS)) console.log(`  sample guest (${name}): /?i=${tok}`);
  });
}
