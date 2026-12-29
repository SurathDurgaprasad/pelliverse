// In-browser stand-in for the invitation API, used when the site runs with no server (GitHub Pages).
// Same made-up sample wedding as worker/src/memory-store.ts and supabase/seed.sql. RSVPs are kept in
// this browser's localStorage only: nobody else sees them. Answers have the same shape as the real API.
export const DEMO_TOKENS = {
  lakshmi: "LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e",
  ravi: "Rv5TqW8zNc2mHp7xLb4sYd9fGk1jVa3u",
};

const VENUE = { venue_name: "Kalyani Gardens (fictional)", venue_address: "12 Example Road, Rajahmundry, Andhra Pradesh", map_url: null };
const EVENTS = {
  haldi: { kind: "haldi", starts_at: "2027-02-12T09:00:00+05:30", ends_at: "2027-02-12T12:00:00+05:30", venue_name: "Bride's family home (fictional)", venue_address: "4-56 Example Colony, Rajahmundry, Andhra Pradesh", map_url: null },
  pelli: { kind: "pelli", starts_at: "2027-02-13T06:30:00+05:30", ends_at: "2027-02-13T10:00:00+05:30", ...VENUE },
  reception: { kind: "reception", starts_at: "2027-02-13T19:00:00+05:30", ends_at: "2027-02-13T22:30:00+05:30", ...VENUE },
};
const GUESTS = {
  [DEMO_TOKENS.lakshmi]: { display_name: "Lakshmi Aunty & Family", allowed_count: 4, events: ["haldi", "pelli", "reception"] },
  [DEMO_TOKENS.ravi]: { display_name: "Ravi Teja", allowed_count: 1, events: ["reception"] },
};
const WEDDING = { slug: "sravya-weds-kiran", bride_name: "Sravya", groom_name: "Kiran", hashtag: "#SravyaKiranPelli" };
const KEY = "pelliverse.demo.rsvps";
const MEALS = ["veg", "non_veg", "jain"];

/** Same rules as worker/src/validation.ts validateRsvp. */
export function validateDemoRsvp(b, allowed) {
  const errors = {};
  if (typeof b.attending !== "boolean") errors.attending = "required";
  let message = "";
  if (b.message !== undefined && b.message !== null) {
    if (typeof b.message !== "string") errors.message = "invalid";
    else if ((message = b.message.trim()).length > 500) errors.message = "too_long";
  }
  let headcount = 0;
  let meal = null;
  if (b.attending === true) {
    if (!Number.isInteger(b.headcount) || b.headcount < 1) errors.headcount = "invalid";
    else if (b.headcount > allowed) errors.headcount = "exceeds_allowed";
    else headcount = b.headcount;
    if (!MEALS.includes(b.meal)) errors.meal = "invalid";
    else meal = b.meal;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: { attending: b.attending, headcount, meal, message } };
}

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

export function createDemoApi({ storage } = {}) {
  let store = storage;
  const st = () => {
    if (!store) {
      try { store = globalThis.localStorage ?? memoryStorage(); } catch { store = memoryStorage(); }
    }
    return store;
  };
  const read = () => { try { return JSON.parse(st().getItem(KEY) ?? "{}") ?? {}; } catch { return {}; } };
  const write = (all) => { try { st().setItem(KEY, JSON.stringify(all)); } catch { /* storage off: kept for this page only */ } };
  const reply = (status, data) => ({ ok: status >= 200 && status < 300, status, data });

  return {
    async get(path) {
      if (path === "/api/health") return reply(200, { ok: true, database: false, demo: true });
      const m = /^\/api\/invite\/([^/]+)$/.exec(path);
      const guest = m && GUESTS[decodeURIComponent(m[1])];
      if (!guest) return reply(404, { error: m ? "invite_not_found" : "not_found" });
      return reply(200, {
        guest: { display_name: guest.display_name, allowed_count: guest.allowed_count },
        wedding: WEDDING,
        events: guest.events.map((k) => ({ ...EVENTS[k] })),
        rsvp: read()[decodeURIComponent(m[1])] ?? null,
      });
    },
    async post(path, body) {
      if (path !== "/api/rsvp") return reply(404, { error: "not_found" });
      if (typeof body !== "object" || body === null) return reply(400, { error: "invalid_json" });
      const guest = GUESTS[body.token];
      if (!guest) return reply(404, { error: "invite_not_found" });
      const r = validateDemoRsvp(body, guest.allowed_count);
      if (!r.ok) return reply(400, { error: "validation_failed", fields: r.errors });
      const saved = { ...r.value, updated_at: new Date().toISOString() };
      const all = read();
      all[body.token] = saved;
      write(all);
      return reply(200, { ok: true, rsvp: saved });
    },
  };
}
