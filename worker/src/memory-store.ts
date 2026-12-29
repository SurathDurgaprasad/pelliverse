// In-memory DataStore with the made-up sample wedding. Used by tests, the local dev server and the
// Node server when no Supabase project is configured (demo mode: RSVPs live until the process restarts).
import type { DataStore, Guest, Rsvp, Wedding, WeddingEvent } from "./data.ts";

export interface Fixture {
  weddings: Wedding[];
  guests: Guest[];
  events: WeddingEvent[];
  guestEvents: { guest_id: string; event_id: string }[];
}

export class MemoryStore implements DataStore {
  rsvps = new Map<string, Rsvp>();
  private fx: Fixture;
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
