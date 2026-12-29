import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PACKAGES as SHOWN, formatRupees } from "../js/packages.js";
import { PACKAGES as SERVER } from "../../worker/src/packages.ts";

describe("prices shown on /pricing", () => {
  it("match the server's price list exactly (same ids, order and rupees)", () => {
    expect(SHOWN.map((p) => [p.id, p.name, p.rupees])).toEqual(Object.entries(SERVER).map(([id, p]) => [id, p.name, p.rupees]));
  });
  it("every package lists what it includes, and exactly one is marked best", () => {
    for (const p of SHOWN) expect(p.items.length, p.id).toBeGreaterThan(2);
    expect(SHOWN.filter((p) => p.best)).toHaveLength(1);
  });
  it("formats rupees with Indian grouping", () => {
    expect(formatRupees(1499)).toBe("₹1,499");
    expect(formatRupees(100000)).toBe("₹1,00,000");
  });
  it("pricing.html has no Telugu script (all Telugu lives in i18n.js) and loads its module", () => {
    const html = readFileSync(new URL("../pricing.html", import.meta.url), "utf8");
    expect(/[ఀ-౿]/.test(html)).toBe(false);
    expect(html).toContain('src="/js/pricing.js"');
    expect(html).toContain('id="order-form"');
  });
});
