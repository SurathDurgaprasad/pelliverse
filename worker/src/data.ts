// Data-access interface. Production uses SupabaseStore (supabase-store.ts); tests use an in-memory fake.
import type { Meal } from "./validation.ts";

export interface Wedding {
  id: string;
  slug: string;
  bride_name: string;
  groom_name: string;
  hashtag: string | null;
}

export interface Guest {
  id: string;
  wedding_id: string;
  display_name: string;
  token: string;
  allowed_count: number;
}

export type EventKind = "haldi" | "mehendi" | "sangeet" | "pelli" | "reception";

export interface WeddingEvent {
  id: string;
  wedding_id: string;
  kind: EventKind;
  starts_at: string; // ISO 8601 with offset
  ends_at: string;
  venue_name: string;
  venue_address: string;
  map_url: string | null;
  sort_order: number;
}

export interface Rsvp {
  guest_id: string;
  attending: boolean;
  headcount: number;
  meal: Meal | null;
  message: string;
  updated_at: string;
}

export type GiftStatus = "created" | "paid";

export interface GiftPayment {
  id: string;
  wedding_id: string;
  guest_id: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  amount_paise: number;
  currency: "INR";
  status: GiftStatus;
  created_at: string;
  paid_at: string | null;
}

export interface DataStore {
  getGuestByToken(token: string): Promise<Guest | null>;
  getWedding(weddingId: string): Promise<Wedding | null>;
  /** Only the events this guest is invited to (via guest_events), ordered by sort_order. */
  getEventsForGuest(guestId: string): Promise<WeddingEvent[]>;
  getRsvp(guestId: string): Promise<Rsvp | null>;
  upsertRsvp(guestId: string, input: Omit<Rsvp, "guest_id" | "updated_at">): Promise<Rsvp>;
  createGiftPayment(input: {
    wedding_id: string;
    guest_id: string;
    razorpay_order_id: string;
    amount_paise: number;
    currency: "INR";
  }): Promise<GiftPayment>;
  getGiftPaymentByOrderId(orderId: string): Promise<GiftPayment | null>;
  /** Marks paid only if currently "created". Returns the updated row. */
  markGiftPaymentPaid(orderId: string, paymentId: string): Promise<GiftPayment>;
}
