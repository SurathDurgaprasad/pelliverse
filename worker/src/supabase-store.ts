// DataStore backed by Supabase's PostgREST API. Uses the service-role key, which bypasses RLS,
// so it must only ever run server-side (inside the Worker). fetch is injected for testability.
import type { DataStore, GiftPayment, Guest, PackageOrder, Rsvp, Wedding, WeddingEvent } from "./data.ts";

export class SupabaseStore implements DataStore {
  private url: string;
  private key: string;
  private fetchFn: typeof fetch;

  constructor(opts: { url: string; serviceRoleKey: string; fetch: typeof fetch }) {
    this.url = opts.url.replace(/\/$/, "");
    this.key = opts.serviceRoleKey;
    this.fetchFn = opts.fetch;
  }

  private async req<T>(method: string, path: string, body?: unknown, prefer?: string): Promise<T> {
    const headers: Record<string, string> = {
      apikey: this.key,
      authorization: `Bearer ${this.key}`,
      "content-type": "application/json",
    };
    if (prefer) headers.prefer = prefer;
    const res = await this.fetchFn(`${this.url}/rest/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`supabase_request_failed_${res.status}`);
    return (await res.json()) as T;
  }

  private static eq(v: string) {
    return `eq.${encodeURIComponent(v)}`;
  }

  async getGuestByToken(token: string): Promise<Guest | null> {
    const rows = await this.req<Guest[]>(
      "GET",
      `guests?select=id,wedding_id,display_name,token,allowed_count&token=${SupabaseStore.eq(token)}&limit=1`,
    );
    return rows[0] ?? null;
  }

  async getWedding(id: string): Promise<Wedding | null> {
    const rows = await this.req<Wedding[]>("GET", `weddings?select=id,slug,bride_name,groom_name,hashtag&id=${SupabaseStore.eq(id)}&limit=1`);
    return rows[0] ?? null;
  }

  async getEventsForGuest(guestId: string): Promise<WeddingEvent[]> {
    const rows = await this.req<{ events: WeddingEvent | null }[]>(
      "GET",
      `guest_events?select=events(*)&guest_id=${SupabaseStore.eq(guestId)}`,
    );
    return rows
      .map((r) => r.events)
      .filter((e): e is WeddingEvent => e !== null)
      .sort((a, b) => a.sort_order - b.sort_order);
  }

  async getRsvp(guestId: string): Promise<Rsvp | null> {
    const rows = await this.req<Rsvp[]>("GET", `rsvps?select=*&guest_id=${SupabaseStore.eq(guestId)}&limit=1`);
    return rows[0] ?? null;
  }

  async upsertRsvp(guestId: string, input: Omit<Rsvp, "guest_id" | "updated_at">): Promise<Rsvp> {
    const rows = await this.req<Rsvp[]>(
      "POST",
      "rsvps?on_conflict=guest_id",
      { guest_id: guestId, ...input, updated_at: new Date().toISOString() },
      "resolution=merge-duplicates,return=representation",
    );
    if (!rows[0]) throw new Error("rsvp_upsert_empty");
    return rows[0];
  }

  async createGiftPayment(input: Parameters<DataStore["createGiftPayment"]>[0]): Promise<GiftPayment> {
    const rows = await this.req<GiftPayment[]>("POST", "gift_payments", { ...input, status: "created" }, "return=representation");
    if (!rows[0]) throw new Error("gift_insert_empty");
    return rows[0];
  }

  async getGiftPaymentByOrderId(orderId: string): Promise<GiftPayment | null> {
    const rows = await this.req<GiftPayment[]>("GET", `gift_payments?select=*&razorpay_order_id=${SupabaseStore.eq(orderId)}&limit=1`);
    return rows[0] ?? null;
  }

  async markGiftPaymentPaid(orderId: string, paymentId: string): Promise<GiftPayment> {
    const rows = await this.req<GiftPayment[]>(
      "PATCH",
      `gift_payments?razorpay_order_id=${SupabaseStore.eq(orderId)}&status=eq.created`,
      { status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString() },
      "return=representation",
    );
    if (!rows[0]) throw new Error("gift_not_markable");
    return rows[0];
  }

  async createPackageOrder(input: Parameters<DataStore["createPackageOrder"]>[0]): Promise<PackageOrder> {
    const rows = await this.req<PackageOrder[]>("POST", "package_orders", { ...input, status: "created" }, "return=representation");
    if (!rows[0]) throw new Error("order_insert_empty");
    return rows[0];
  }

  async getPackageOrderByOrderId(orderId: string): Promise<PackageOrder | null> {
    const rows = await this.req<PackageOrder[]>("GET", `package_orders?select=*&razorpay_order_id=${SupabaseStore.eq(orderId)}&limit=1`);
    return rows[0] ?? null;
  }

  async markPackageOrderPaid(orderId: string, paymentId: string): Promise<PackageOrder> {
    const rows = await this.req<PackageOrder[]>(
      "PATCH",
      `package_orders?razorpay_order_id=${SupabaseStore.eq(orderId)}&status=neq.paid`,
      { status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString() },
      "return=representation",
    );
    if (!rows[0]) throw new Error("order_not_markable");
    return rows[0];
  }

  async markPackageOrderFailed(orderId: string): Promise<PackageOrder | null> {
    const rows = await this.req<PackageOrder[]>(
      "PATCH",
      `package_orders?razorpay_order_id=${SupabaseStore.eq(orderId)}&status=eq.created`,
      { status: "failed" },
      "return=representation",
    );
    return rows[0] ?? null;
  }

  async listPackageOrders(opts: { status?: PackageOrder["status"]; limit: number }): Promise<PackageOrder[]> {
    const status = opts.status ? `&status=${SupabaseStore.eq(opts.status)}` : "";
    return this.req<PackageOrder[]>("GET", `package_orders?select=*${status}&order=created_at.desc&limit=${opts.limit}`);
  }
}
