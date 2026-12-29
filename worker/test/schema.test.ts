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
const TABLES = ["weddings", "guests", "events", "guest_events", "rsvps", "gift_payments", "package_orders"];

describe("supabase migrations (static checks)", () => {
  it("creates every required table", () => {
    for (const t of TABLES) expect(migrations, t).toMatch(new RegExp(String.raw`create table public\.${t}\b`));
  });
  it("enables row level security on every table", () => {
    for (const t of TABLES) expect(migrations, t).toMatch(new RegExp(String.raw`alter table public\.${t}\s+enable row level security`));
  });
  it("grants no policy to the anon role and no browser write policy on gift_payments or rsvps", () => {
    expect(migrations).not.toMatch(/to\s+anon/i);
    expect(migrations).not.toMatch(/on public\.gift_payments for (insert|update|all)/i);
    expect(migrations).not.toMatch(/on public\.rsvps for (insert|update|all)/i);
  });
  it("gives package_orders no policy at all (only the Worker's service role touches orders)", () => {
    expect(migrations).not.toMatch(/create policy[^;]*on public\.package_orders/i);
    expect(migrations).toMatch(/revoke all on public\.package_orders from anon, authenticated/);
  });
  it("allows exactly the packages the Worker sells", async () => {
    const { PACKAGE_IDS } = await import("../src/packages.ts");
    const m = migrations.match(/package\s+text not null check \(package in \(([^)]*)\)\)/);
    expect(m).toBeTruthy();
    expect(m![1].split(",").map((x) => x.trim().replace(/'/g, ""))).toEqual(PACKAGE_IDS);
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
