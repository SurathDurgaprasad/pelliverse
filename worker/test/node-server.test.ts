import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { AddressInfo } from "node:net";
// @ts-ignore plain ESM module without type declarations
import { appFromEnv, createNodeServer, DEFAULT_ORIGINS } from "../../server/node-server.mjs";
import { TOKENS } from "./fakes/memory-store.ts";

const PAGES = "https://surathdurgaprasad.github.io";
let server: any;
let base = "";

beforeAll(async () => {
  const { app, mode } = appFromEnv({});
  expect(mode).toBe("demo");
  server = createNodeServer({ app });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server?.close(r));
});

describe("Node server (Hugging Face Space and npm start)", () => {
  it("runs in demo mode without Supabase and answers health", async () => {
    const res = await fetch(`${base}/api/health`);
    expect(await res.json()).toEqual({ ok: true, database: false });
  });

  it("serves the sample guest from memory and accepts an RSVP from the GitHub Pages origin", async () => {
    expect(DEFAULT_ORIGINS).toContain(PAGES);
    const inv = await fetch(`${base}/api/invite/${TOKENS.ravi}`, { headers: { origin: PAGES } });
    expect(inv.status).toBe(200);
    expect(inv.headers.get("access-control-allow-origin")).toBe(PAGES);
    const rsvp = await fetch(`${base}/api/rsvp`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PAGES },
      body: JSON.stringify({ token: TOKENS.ravi, attending: false }),
    });
    expect(rsvp.status).toBe(200);
  });

  it("refuses a POST from an unknown origin", async () => {
    const res = await fetch(`${base}/api/rsvp`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example.com" },
      body: JSON.stringify({ token: TOKENS.ravi, attending: false }),
    });
    expect(res.status).toBe(403);
  });

  it("redirects /i/<token> to ./?i=<token> and serves the pages with relative assets", async () => {
    const r = await fetch(`${base}/i/${TOKENS.lakshmi}`, { redirect: "manual" });
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe(`/?i=${TOKENS.lakshmi}`);
    for (const p of ["/", "/make.html", "/make", "/css/styles.css", "/js/app.js", "/config.js"]) {
      expect((await fetch(base + p)).status, p).toBe(200);
    }
  });

  it("does not serve files outside web/ or the browser tests", async () => {
    expect((await fetch(`${base}/..%2Fpackage.json`)).status).toBe(404);
    expect((await fetch(`${base}/test/i18n.test.js`)).status).toBe(404);
  });
});
