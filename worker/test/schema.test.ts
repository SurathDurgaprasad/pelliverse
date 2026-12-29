import { describe, it, expect } from "vitest";
import { isPlausibleToken } from "../src/validation.ts";
import { readMigrations, readSeed } from "./fakes/sql-files.ts";

const migrations = readMigrations().join("\n");
const seedRaw = readSeed();
// ignore SQL comment lines (they describe the formats, e.g. "+91 90000 000XX")
const seed = seedRaw
  .split(/\r?\n/)
  .filter((l: string) => !l.trim().startsWith("--"))
  .join("\n");
const TABLES = ["weddings", "guests", "events", "guest_events", "rsvps"];

describe("supabase migrations (static checks)", () => {
  it("creates every required table", () => {
    for (const t of TABLES) expect(migrations, t).toMatch(new RegExp(String.raw`create table public\.${t}\b`));
  });
  it("enables row level security on every table", () => {
    for (const t of TABLES) expect(migrations, t).toMatch(new RegExp(String.raw`alter table public\.${t}\s+enable row level security`));
  });
  it("grants no policy to the anon role and no browser write policy on rsvps", () => {
    expect(migrations).not.toMatch(/to\s+anon/i);
    expect(migrations).not.toMatch(/on public\.rsvps for (insert|update|all)/i);
  });
  it("has no payment tables or columns (PelliVerse is free)", () => {
    expect(migrations).not.toMatch(/gift_payments|package_orders|razorpay|amount_paise/i);
  });
  it("has guests.token unique and guests.allowed_count", () => {
    expect(migrations).toMatch(/token\s+text not null unique/);
    expect(migrations).toMatch(/allowed_count\s+smallint/);
  });
});

describe("seed.sql", () => {
  it("uses only well-formed guest tokens, +91 90000 000XX phones and example.com emails", () => {
    const tokens = [...seed.matchAll(/'([A-Za-z0-9_-]{32})'/g)].map((m) => m[1]);
    expect(tokens.length).toBeGreaterThanOrEqual(4);
    for (const t of tokens) expect(isPlausibleToken(t)).toBe(true);
    for (const p of seed.match(/\+91 [0-9 ]+/g) ?? []) expect(p.trim()).toMatch(/^\+91 90000 000\d\d$/);
    for (const e of seed.match(/[\w.+-]+@[\w.-]+/g) ?? []) expect(e).toMatch(/@example\.com$/);
  });
  it("contains no Telugu script (all Telugu lives in web/js/i18n.js)", () => {
    expect(/[ఀ-౿]/.test(seed)).toBe(false);
  });
});
