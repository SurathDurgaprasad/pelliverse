// Reads supabase/ SQL files using plain string paths (avoids the DOM-vs-Node URL type clash
// between @cloudflare/workers-types and @types/node).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const SUPABASE_DIR = join(import.meta.dirname, "..", "..", "..", "supabase");

/** Migration file contents, in filename (= timestamp) order. */
export function readMigrations(): string[] {
  const dir = join(SUPABASE_DIR, "migrations");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"));
}

export function readSeed(): string {
  return readFileSync(join(SUPABASE_DIR, "seed.sql"), "utf8");
}
