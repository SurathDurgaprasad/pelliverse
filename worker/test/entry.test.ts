import { describe, it, expect } from "vitest";
import worker from "../src/index.ts";

describe("worker entry", () => {
  it("fails closed with 503 when Supabase env vars are missing (no network attempted)", async () => {
    const res = await worker.fetch(new Request("https://api.test/api/invite/x"), {});
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "database_not_configured" });
  });
});
