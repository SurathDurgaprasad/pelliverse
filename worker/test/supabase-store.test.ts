import { describe, it, expect } from "vitest";
import { SupabaseStore } from "../src/supabase-store.ts";

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

function fakeFetch(responder: (c: Call) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const c: Call = {
      url,
      method: init.method ?? "GET",
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(c);
    const r = responder(c);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const URL_ = "https://demo-ref.supabase.co";
const KEY = "service-role-placeholder";

describe("SupabaseStore (PostgREST over an injected fetch; no network)", () => {
  it("looks up a guest by token with service-role headers and URL-encoding", async () => {
    const { f, calls } = fakeFetch(() => ({ body: [{ id: "g1", wedding_id: "w1", display_name: "A", token: "t", allowed_count: 2 }] }));
    const s = new SupabaseStore({ url: URL_, serviceRoleKey: KEY, fetch: f });
    const g = await s.getGuestByToken("ab-c_d");
    expect(g?.id).toBe("g1");
    expect(calls[0].url).toBe(
      `${URL_}/rest/v1/guests?select=id,wedding_id,display_name,token,allowed_count&token=eq.ab-c_d&limit=1`,
    );
    expect(calls[0].headers.apikey).toBe(KEY);
    expect(calls[0].headers.authorization).toBe(`Bearer ${KEY}`);
  });

  it("returns null when no guest row matches", async () => {
    const { f } = fakeFetch(() => ({ body: [] }));
    expect(await new SupabaseStore({ url: URL_, serviceRoleKey: KEY, fetch: f }).getGuestByToken("x")).toBeNull();
  });

  it("flattens guest_events -> events and sorts by sort_order", async () => {
    const { f, calls } = fakeFetch(() => ({
      body: [{ events: { id: "e2", kind: "pelli", sort_order: 2 } }, { events: { id: "e1", kind: "haldi", sort_order: 1 } }],
    }));
    const evs = await new SupabaseStore({ url: URL_, serviceRoleKey: KEY, fetch: f }).getEventsForGuest("g1");
    expect(evs.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(calls[0].url).toContain("/rest/v1/guest_events?select=events(*)&guest_id=eq.g1");
  });

  it("upserts an RSVP on guest_id conflict", async () => {
    const { f, calls } = fakeFetch((c) => ({ body: [{ ...(c.body as object), updated_at: "now" }] }));
    const r = await new SupabaseStore({ url: URL_, serviceRoleKey: KEY, fetch: f }).upsertRsvp("g1", {
      attending: true,
      headcount: 2,
      meal: "veg",
      message: "hi",
    });
    expect(r.headcount).toBe(2);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toBe(`${URL_}/rest/v1/rsvps?on_conflict=guest_id`);
    expect(calls[0].headers.prefer).toBe("resolution=merge-duplicates,return=representation");
    expect(calls[0].body).toMatchObject({ guest_id: "g1", attending: true, headcount: 2 });
  });

  it("marks paid only where status is still 'created', and throws if nothing changed", async () => {
    const { f, calls } = fakeFetch(() => ({ body: [] }));
    const s = new SupabaseStore({ url: URL_, serviceRoleKey: KEY, fetch: f });
    await expect(s.markGiftPaymentPaid("order_1", "pay_1")).rejects.toThrow("gift_not_markable");
    expect(calls[0].method).toBe("PATCH");
    expect(calls[0].url).toBe(`${URL_}/rest/v1/gift_payments?razorpay_order_id=eq.order_1&status=eq.created`);
    expect(calls[0].body).toMatchObject({ status: "paid", razorpay_payment_id: "pay_1" });
  });

  it("package orders: mark paid where not yet paid, mark failed only where still created", async () => {
    const { f, calls } = fakeFetch(() => ({ body: [] }));
    const s = new SupabaseStore({ url: URL_, serviceRoleKey: KEY, fetch: f });
    await expect(s.markPackageOrderPaid("order_1", "pay_1")).rejects.toThrow("order_not_markable");
    expect(calls[0].url).toBe(`${URL_}/rest/v1/package_orders?razorpay_order_id=eq.order_1&status=neq.paid`);
    expect(calls[0].body).toMatchObject({ status: "paid", razorpay_payment_id: "pay_1" });
    expect(await s.markPackageOrderFailed("order_1")).toBeNull();
    expect(calls[1].url).toBe(`${URL_}/rest/v1/package_orders?razorpay_order_id=eq.order_1&status=eq.created`);
    expect(calls[1].body).toEqual({ status: "failed" });
  });

  it("lists package orders newest first with an optional status filter", async () => {
    const { f, calls } = fakeFetch(() => ({ body: [] }));
    const s = new SupabaseStore({ url: URL_, serviceRoleKey: KEY, fetch: f });
    await s.listPackageOrders({ limit: 50 });
    await s.listPackageOrders({ status: "paid", limit: 10 });
    expect(calls[0].url).toBe(`${URL_}/rest/v1/package_orders?select=*&order=created_at.desc&limit=50`);
    expect(calls[1].url).toBe(`${URL_}/rest/v1/package_orders?select=*&status=eq.paid&order=created_at.desc&limit=10`);
  });

  it("throws a generic error (no response body) on HTTP failure", async () => {
    const { f } = fakeFetch(() => ({ status: 500, body: { message: "secret detail" } }));
    await expect(new SupabaseStore({ url: URL_, serviceRoleKey: KEY, fetch: f }).getWedding("w1")).rejects.toThrow(
      "supabase_request_failed_500",
    );
  });
});
