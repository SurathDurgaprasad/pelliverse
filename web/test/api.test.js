import { describe, it, expect } from "vitest";
import { apiUrl, createApi } from "../js/api.js";
import { createDemoApi, DEMO_TOKENS } from "../js/demo-api.js";

const res = (status, body, json = true) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (!json) throw new Error("html"); return body; } });

describe("apiUrl", () => {
  it("uses a relative path with no apiBase, so it works under /<repo>/ on GitHub Pages", () => {
    expect(apiUrl("", "/api/health")).toBe("api/health");
    expect(apiUrl("https://pelliverse.onrender.com/", "/api/rsvp")).toBe("https://pelliverse.onrender.com/api/rsvp");
  });
});

describe("createApi mode", () => {
  it("uses the server when same-site /api/health answers", async () => {
    const calls = [];
    const api = createApi({ config: { apiBase: "" }, fetchFn: async (u) => { calls.push(u); return res(200, { ok: true, database: true }); } });
    expect(await api.mode()).toBe("server");
    await api.get("/api/invite/x");
    expect(calls).toEqual(["api/health", "api/invite/x"]);
  });

  it("falls back to the browser demo when nothing on this site answers (GitHub Pages 404 page)", async () => {
    const api = createApi({ config: {}, fetchFn: async () => res(404, null, false) });
    expect(await api.mode()).toBe("demo");
    const inv = await api.get(`/api/invite/${DEMO_TOKENS.ravi}`);
    expect(inv.ok).toBe(true);
    expect(inv.data.guest.display_name).toBe("Ravi Teja");
  });

  it("never uses the demo when an apiBase is set, even if the server is down", async () => {
    const api = createApi({ config: { apiBase: "https://x.onrender.com" }, fetchFn: async () => { throw new Error("offline"); } });
    expect(await api.mode()).toBe("server");
    expect(await api.get("/api/invite/x")).toEqual({ ok: false, status: 0, data: null });
  });

  it("honours demo: true and demo: false", async () => {
    expect(await createApi({ config: { demo: true }, fetchFn: async () => res(200, { ok: true }) }).mode()).toBe("demo");
    expect(await createApi({ config: { demo: false }, fetchFn: async () => res(404, null, false) }).mode()).toBe("server");
  });
});

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

describe("browser demo API (same answers as the real API)", () => {
  it("shows a guest only their events", async () => {
    const demo = createDemoApi({ storage: memStorage() });
    const lakshmi = await demo.get(`/api/invite/${DEMO_TOKENS.lakshmi}`);
    expect(lakshmi.data.events.map((e) => e.kind)).toEqual(["haldi", "pelli", "reception"]);
    expect((await demo.get(`/api/invite/${DEMO_TOKENS.ravi}`)).data.events.map((e) => e.kind)).toEqual(["reception"]);
    expect((await demo.get(`/api/invite/${"A".repeat(32)}`)).status).toBe(404);
  });

  it("saves an RSVP in browser storage and returns it with the invite", async () => {
    const storage = memStorage();
    const demo = createDemoApi({ storage });
    const r = await demo.post("/api/rsvp", { token: DEMO_TOKENS.lakshmi, attending: true, headcount: 3, meal: "veg", message: " Blessings! " });
    expect(r.status).toBe(200);
    expect(r.data.rsvp).toMatchObject({ attending: true, headcount: 3, meal: "veg", message: "Blessings!" });
    const again = await createDemoApi({ storage }).get(`/api/invite/${DEMO_TOKENS.lakshmi}`);
    expect(again.data.rsvp).toMatchObject({ headcount: 3 });
  });

  it("applies the server's rules: head count cap, meal, decline", async () => {
    const demo = createDemoApi({ storage: memStorage() });
    const over = await demo.post("/api/rsvp", { token: DEMO_TOKENS.ravi, attending: true, headcount: 2, meal: "veg" });
    expect(over).toEqual({ ok: false, status: 400, data: { error: "validation_failed", fields: { headcount: "exceeds_allowed" } } });
    const meal = await demo.post("/api/rsvp", { token: DEMO_TOKENS.ravi, attending: true, headcount: 1, meal: "pizza" });
    expect(meal.data.fields).toEqual({ meal: "invalid" });
    const no = await demo.post("/api/rsvp", { token: DEMO_TOKENS.ravi, attending: false, headcount: 5 });
    expect(no.data.rsvp).toMatchObject({ attending: false, headcount: 0, meal: null });
  });

  it("works when the browser blocks storage", async () => {
    const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
    const demo = createDemoApi({ storage: blocked });
    expect((await demo.post("/api/rsvp", { token: DEMO_TOKENS.ravi, attending: false })).status).toBe(200);
  });
});
