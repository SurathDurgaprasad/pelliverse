// Executes the real migration + seed in PGlite (Postgres compiled to WASM, in-process, no network)
// and checks row level security behaviour as anon, a host, and a stranger.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { SUPABASE_SHIM_SQL } from "./fakes/supabase-shim.ts";
import { readMigrations, readSeed } from "./fakes/sql-files.ts";

const HOST = "aaaaaaaa-0000-4000-8000-00000000a0a0";
const STRANGER = "bbbbbbbb-0000-4000-8000-00000000b0b0";
const WEDDING = "11111111-1111-4111-8111-111111111111";
const GUEST_RAVI = "33333333-0000-4000-8000-000000000002";
let db: PGlite;

async function as(role: "anon" | "authenticated", sub: string | null, sql: string, params: unknown[] = []) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [sub ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_SHIM_SQL);
  for (const sql of readMigrations()) await db.exec(sql);
  await db.exec(readSeed());
  await db.query("insert into auth.users (id) values ($1), ($2)", [HOST, STRANGER]);
  await db.query("update public.weddings set owner_id = $1 where id = $2", [HOST, WEDDING]);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("migration + seed execute on real Postgres (PGlite)", () => {
  it("loads the seed rows", async () => {
    const r = await db.query<{ n: number }>("select count(*)::int as n from public.guests");
    expect(r.rows[0].n).toBe(4);
  });
  it("has RLS enabled on all seven tables", async () => {
    const r = await db.query<{ relname: string }>(
      "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity order by relname",
    );
    expect(r.rows.map((x) => x.relname)).toEqual(["events", "gift_payments", "guest_events", "guests", "package_orders", "rsvps", "weddings"]);
  });
});

describe("anon role (a browser with the public anon key)", () => {
  it("cannot read guests (tokens stay secret)", async () => {
    await expect(as("anon", null, "select token from public.guests")).rejects.toThrow(/permission denied/);
  });
  it("cannot mark a gift as paid", async () => {
    await expect(as("anon", null, "update public.gift_payments set status = 'paid'")).rejects.toThrow(/permission denied/);
  });
});

describe("package_orders (customer phones and emails)", () => {
  it("anon and even a wedding host cannot read or insert orders", async () => {
    await expect(as("anon", null, "select phone from public.package_orders")).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", HOST, "select phone from public.package_orders")).rejects.toThrow(/permission denied/);
    await expect(
      as("authenticated", HOST, "insert into public.package_orders (package, amount_paise, customer_name, phone, razorpay_order_id) values ('basic', 69900, 'X', '9000000011', 'order_p')"),
    ).rejects.toThrow(/permission denied/);
  });
  it("rejects an unknown package and a 'paid' order without a payment id", async () => {
    await expect(
      db.query("insert into public.package_orders (package, amount_paise, customer_name, phone, razorpay_order_id) values ('gold', 1, 'X', '9000000011', 'order_q')"),
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.query("insert into public.package_orders (package, amount_paise, customer_name, phone, razorpay_order_id, status) values ('basic', 69900, 'X', '9000000011', 'order_r', 'paid')"),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("authenticated host vs stranger", () => {
  it("the host sees their guest list; a stranger sees nothing", async () => {
    expect((await as("authenticated", HOST, "select id from public.guests")).rows).toHaveLength(4);
    expect((await as("authenticated", STRANGER, "select id from public.guests")).rows).toHaveLength(0);
  });
  it("the host can read RSVPs but cannot write them", async () => {
    expect((await as("authenticated", HOST, "select guest_id from public.rsvps")).rows).toHaveLength(1);
    await expect(
      as("authenticated", HOST, "insert into public.rsvps (guest_id, attending, headcount, meal) values ($1, true, 1, 'veg')", [GUEST_RAVI]),
    ).rejects.toThrow(/row-level security|permission denied/);
  });
  it("even the host cannot insert or update gift_payments (only the Worker's service role can)", async () => {
    await expect(
      as("authenticated", HOST, "insert into public.gift_payments (wedding_id, guest_id, razorpay_order_id, amount_paise) values ($1, $2, 'order_x', 50000)", [WEDDING, GUEST_RAVI]),
    ).rejects.toThrow(/row-level security|permission denied/);
  });
});

describe("database-level constraints", () => {
  it("rejects an RSVP headcount above the guest's allowed_count", async () => {
    await expect(
      db.query("insert into public.rsvps (guest_id, attending, headcount, meal) values ($1, true, 2, 'veg')", [GUEST_RAVI]),
    ).rejects.toThrow(/exceeds allowed_count/);
  });
  it("rejects a 'paid' gift without a payment id", async () => {
    await expect(
      db.query("insert into public.gift_payments (wedding_id, guest_id, razorpay_order_id, amount_paise, status) values ($1, $2, 'order_y', 50000, 'paid')", [WEDDING, GUEST_RAVI]),
    ).rejects.toThrow(/check constraint/);
  });
  it("rejects a malformed guest token", async () => {
    await expect(
      db.query("insert into public.guests (wedding_id, display_name, token) values ($1, 'X', 'short')", [WEDDING]),
    ).rejects.toThrow(/check constraint/);
  });
});
