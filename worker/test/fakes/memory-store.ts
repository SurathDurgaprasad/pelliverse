// In-memory DataStore fake used by tests and the local dev server.
import type { DataStore, Guest, GiftPayment, PackageOrder, Rsvp, Wedding, WeddingEvent } from "../../src/data.ts";

export interface Fixture {
  weddings: Wedding[];
  guests: Guest[];
  events: WeddingEvent[];
  guestEvents: { guest_id: string; event_id: string }[];
}

export class MemoryStore implements DataStore {
  rsvps = new Map<string, Rsvp>();
  gifts = new Map<string, GiftPayment>();
  orders = new Map<string, PackageOrder>();
  private fx: Fixture;
  private seq = 0;
  constructor(fx: Fixture) {
    this.fx = fx;
  }
  async getGuestByToken(token: string) {
    return this.fx.guests.find((g) => g.token === token) ?? null;
  }
  async getWedding(id: string) {
    return this.fx.weddings.find((w) => w.id === id) ?? null;
  }
  async getEventsForGuest(guestId: string) {
    const ids = new Set(this.fx.guestEvents.filter((ge) => ge.guest_id === guestId).map((ge) => ge.event_id));
    return this.fx.events.filter((e) => ids.has(e.id)).sort((a, b) => a.sort_order - b.sort_order);
  }
  async getRsvp(guestId: string) {
    return this.rsvps.get(guestId) ?? null;
  }
  async upsertRsvp(guestId: string, input: Omit<Rsvp, "guest_id" | "updated_at">) {
    const row: Rsvp = { guest_id: guestId, ...input, updated_at: new Date().toISOString() };
    this.rsvps.set(guestId, row);
    return row;
  }
  async createGiftPayment(input: Parameters<DataStore["createGiftPayment"]>[0]) {
    const row: GiftPayment = {
      id: `gift_${++this.seq}`,
      ...input,
      razorpay_payment_id: null,
      status: "created",
      created_at: new Date().toISOString(),
      paid_at: null,
    };
    this.gifts.set(input.razorpay_order_id, row);
    return row;
  }
  async getGiftPaymentByOrderId(orderId: string) {
    return this.gifts.get(orderId) ?? null;
  }
  async markGiftPaymentPaid(orderId: string, paymentId: string) {
    const row = this.gifts.get(orderId);
    if (!row || row.status !== "created") throw new Error("not_markable");
    const updated: GiftPayment = { ...row, status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString() };
    this.gifts.set(orderId, updated);
    return updated;
  }
  async createPackageOrder(input: Parameters<DataStore["createPackageOrder"]>[0]) {
    const row: PackageOrder = {
      id: `ord_${++this.seq}`,
      ...input,
      status: "created",
      razorpay_payment_id: null,
      created_at: new Date(Date.now() + this.seq).toISOString(),
      paid_at: null,
    };
    this.orders.set(input.razorpay_order_id, row);
    return row;
  }
  async getPackageOrderByOrderId(orderId: string) {
    return this.orders.get(orderId) ?? null;
  }
  async markPackageOrderPaid(orderId: string, paymentId: string) {
    const row = this.orders.get(orderId);
    if (!row || row.status === "paid") throw new Error("not_markable");
    const updated: PackageOrder = { ...row, status: "paid", razorpay_payment_id: paymentId, paid_at: new Date().toISOString() };
    this.orders.set(orderId, updated);
    return updated;
  }
  async markPackageOrderFailed(orderId: string) {
    const row = this.orders.get(orderId);
    if (!row || row.status !== "created") return null;
    const updated: PackageOrder = { ...row, status: "failed" };
    this.orders.set(orderId, updated);
    return updated;
  }
  async listPackageOrders(opts: { status?: PackageOrder["status"]; limit: number }) {
    return [...this.orders.values()]
      .filter((o) => !opts.status || o.status === opts.status)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, opts.limit);
  }
}

export const TOKENS = {
  lakshmi: "LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e",
  ravi: "Rv5TqW8zNc2mHp7xLb4sYd9fGk1jVa3u",
};

export function sampleFixture(): Fixture {
  const w = "11111111-1111-4111-8111-111111111111";
  const ev = (id: string, kind: WeddingEvent["kind"], start: string, end: string, order: number): WeddingEvent => ({
    id,
    wedding_id: w,
    kind,
    starts_at: start,
    ends_at: end,
    venue_name: "Kalyani Gardens (fictional)",
    venue_address: "12 Example Road, Rajahmundry, Andhra Pradesh",
    map_url: null,
    sort_order: order,
  });
  return {
    weddings: [{ id: w, slug: "sravya-weds-kiran", bride_name: "Sravya", groom_name: "Kiran", hashtag: "#SravyaKiranPelli" }],
    guests: [
      { id: "g-lakshmi", wedding_id: w, display_name: "Lakshmi Aunty & Family", token: TOKENS.lakshmi, allowed_count: 4 },
      { id: "g-ravi", wedding_id: w, display_name: "Ravi Teja", token: TOKENS.ravi, allowed_count: 1 },
    ],
    events: [
      {
        ...ev("e-haldi", "haldi", "2027-02-12T09:00:00+05:30", "2027-02-12T12:00:00+05:30", 1),
        venue_name: "Bride's family home (fictional)",
        venue_address: "4-56 Example Colony, Rajahmundry, Andhra Pradesh",
      },
      ev("e-pelli", "pelli", "2027-02-13T06:30:00+05:30", "2027-02-13T10:00:00+05:30", 2),
      ev("e-reception", "reception", "2027-02-13T19:00:00+05:30", "2027-02-13T22:30:00+05:30", 3),
    ],
    guestEvents: [
      { guest_id: "g-lakshmi", event_id: "e-haldi" },
      { guest_id: "g-lakshmi", event_id: "e-pelli" },
      { guest_id: "g-lakshmi", event_id: "e-reception" },
      { guest_id: "g-ravi", event_id: "e-reception" },
    ],
  };
}

export class FakeRazorpay {
  orders: { amountPaise: number; receipt: string }[] = [];
  fail = false;
  async createOrder(input: { amountPaise: number; currency: "INR"; receipt: string }) {
    if (this.fail) throw new Error("razorpay_down");
    this.orders.push(input);
    const id = `order_FAKE${String(this.orders.length).padStart(6, "0")}`;
    return { id, amount: input.amountPaise, currency: input.currency, receipt: input.receipt };
  }
}
