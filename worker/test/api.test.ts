import { describe, it, expect, beforeEach, vi } from "vitest";
import { createApp, type AppEnv } from "../src/app.ts";
import worker from "../src/index.ts";
import { MemoryStore, sampleFixture, TOKENS } from "./fakes/memory-store.ts";

const ORIGIN = "http://localhost:8787";
let store: MemoryStore;
let env: AppEnv;
let app: (req: Request) => Promise<Response>;

beforeEach(() => {
  store = new MemoryStore(sampleFixture());
  env = { ALLOWED_ORIGINS: ORIGIN };
  app = createApp({ store, env });
});

const get = (path: string, headers: Record<string, string> = {}) => app(new Request(`https://api.test${path}`, { headers }));
const post = (path: string, body: unknown) =>
  app(
    new Request(`https://api.test${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("GET /api/invite/:token", () => {
  it("returns the guest's name, allowed count and only their events", async () => {
    const res = await get(`/api/invite/${TOKENS.ravi}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.guest).toEqual({ display_name: "Ravi Teja", allowed_count: 1 });
    expect(body.events.map((e: { kind: string }) => e.kind)).toEqual(["reception"]);
    expect(body.wedding.bride_name).toBe("Sravya");
    expect(body.rsvp).toBeNull();
  });

  it("does not leak the token or internal ids", async () => {
    const text = await (await get(`/api/invite/${TOKENS.lakshmi}`)).text();
    expect(text).not.toContain(TOKENS.lakshmi);
    expect(text).not.toContain("g-lakshmi");
  });

  it("returns 404 for an unknown but well-formed token", async () => {
    const res = await get(`/api/invite/${"A".repeat(32)}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "invite_not_found" });
  });

  it("returns 404 for a malformed token without touching the store", async () => {
    let called = false;
    store.getGuestByToken = async () => {
      called = true;
      return null;
    };
    const res = await get(`/api/invite/short`);
    expect(res.status).toBe(404);
    expect(called).toBe(false);
  });

  it("includes an existing RSVP so the form can be pre-filled", async () => {
    await post("/api/rsvp", { token: TOKENS.lakshmi, attending: true, headcount: 3, meal: "veg", message: "" });
    const body = (await (await get(`/api/invite/${TOKENS.lakshmi}`)).json()) as any;
    expect(body.rsvp).toMatchObject({ attending: true, headcount: 3, meal: "veg" });
  });

  it("sets no-store caching and CORS for allowed origins", async () => {
    const res = await get(`/api/invite/${TOKENS.ravi}`, { origin: ORIGIN });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const other = await get(`/api/invite/${TOKENS.ravi}`, { origin: "https://evil.example.com" });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("POST /api/rsvp", () => {
  it("stores a valid RSVP", async () => {
    const res = await post("/api/rsvp", { token: TOKENS.lakshmi, attending: true, headcount: 4, meal: "non_veg", message: " See you! " });
    expect(res.status).toBe(200);
    expect(store.rsvps.get("g-lakshmi")).toMatchObject({ attending: true, headcount: 4, meal: "non_veg", message: "See you!" });
  });

  it("rejects a headcount above the guest's allowed_count (server-side cap)", async () => {
    const res = await post("/api/rsvp", { token: TOKENS.ravi, attending: true, headcount: 2, meal: "veg" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "validation_failed", fields: { headcount: "exceeds_allowed" } });
    expect(store.rsvps.size).toBe(0);
  });

  it("stores a decline with headcount 0", async () => {
    const res = await post("/api/rsvp", { token: TOKENS.ravi, attending: false });
    expect(res.status).toBe(200);
    expect(store.rsvps.get("g-ravi")).toMatchObject({ attending: false, headcount: 0, meal: null });
  });

  it("updates (not duplicates) an existing RSVP", async () => {
    await post("/api/rsvp", { token: TOKENS.lakshmi, attending: true, headcount: 2, meal: "veg" });
    await post("/api/rsvp", { token: TOKENS.lakshmi, attending: false });
    expect(store.rsvps.size).toBe(1);
    expect(store.rsvps.get("g-lakshmi")?.attending).toBe(false);
  });

  it("returns 404 for an unknown token and 400 for invalid JSON", async () => {
    expect((await post("/api/rsvp", { token: "B".repeat(32), attending: false })).status).toBe(404);
    const bad = await post("/api/rsvp", "{not json");
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "invalid_json" });
  });
});

describe("browser POST guard", () => {
  it("rejects a non-JSON content type (cross-site form posts) with 415", async () => {
    const res = await app(
      new Request("https://api.test/api/rsvp", { method: "POST", headers: { "content-type": "text/plain", origin: ORIGIN }, body: "{}" }),
    );
    expect(res.status).toBe(415);
  });

  it("rejects a POST from an origin that is not allowed with 403", async () => {
    const res = await app(
      new Request("https://api.test/api/rsvp", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://evil.example.com" },
        body: JSON.stringify({ token: TOKENS.ravi, attending: false }),
      }),
    );
    expect(res.status).toBe(403);
    expect(store.rsvps.size).toBe(0);
  });
});

describe("GET /api/health", () => {
  it("reports configuration as booleans only", async () => {
    expect(await (await get("/api/health")).json()).toEqual({ ok: true, database: true });
  });

  it("answers from the Worker entry point even before Supabase is configured", async () => {
    const res = await worker.fetch(new Request("https://api.test/api/health"), {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, database: false });
  });
});

describe("no payment routes remain (PelliVerse is free)", () => {
  it("answers 404 for every former payment, order, webhook and admin path", async () => {
    for (const path of ["/api/gift/order", "/api/gift/verify", "/api/order", "/api/order/verify", "/api/razorpay/webhook"]) {
      expect((await post(path, {})).status, path).toBe(404);
    }
    expect((await get("/api/admin/orders")).status).toBe(404);
  });
});

describe("routing", () => {
  it("404s unknown routes, 405s wrong methods, answers CORS preflight", async () => {
    expect((await get("/api/nope")).status).toBe(404);
    expect((await get("/api/rsvp")).status).toBe(405);
    const pre = await app(new Request("https://api.test/api/rsvp", { method: "OPTIONS", headers: { origin: ORIGIN } }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-methods")).toContain("POST");
  });

  it("returns 500 JSON (no stack) when the store throws", async () => {
    store.getGuestByToken = async () => {
      throw new Error("db exploded: secret connection string");
    };
    const logged: unknown[][] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      logged.push(args);
    });
    try {
      const res = await get(`/api/invite/${TOKENS.ravi}`);
      expect(res.status).toBe(500);
      expect(await res.text()).toBe(JSON.stringify({ error: "internal_error" }));
      // the log carries only the error class name, never the message (which may hold secrets)
      expect(JSON.stringify(logged)).not.toContain("secret connection string");
    } finally {
      spy.mockRestore();
    }
  });
});
