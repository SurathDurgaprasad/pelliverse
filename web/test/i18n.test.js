import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { STRINGS, t } from "../js/i18n.js";

describe("i18n dictionaries", () => {
  it("Telugu and English have exactly the same keys", () => {
    expect(Object.keys(STRINGS.te).sort()).toEqual(Object.keys(STRINGS.en).sort());
  });
  it("no value is empty", () => {
    for (const lang of ["en", "te"]) for (const [k, v] of Object.entries(STRINGS[lang])) expect(v.trim(), `${lang}.${k}`).not.toBe("");
  });
  it("interpolates {placeholders} and falls back to English then the key", () => {
    expect(t("en", "rsvp.max", { n: 3 })).toContain("3");
    expect(t("te", "rsvp.max", { n: 3 })).toContain("3");
    expect(t("te", "no.such.key")).toBe("no.such.key");
  });
  it("every Telugu string is listed in NATIVE_REVIEW.md with status 'needs native-speaker review'", () => {
    const md = readFileSync(new URL("../../NATIVE_REVIEW.md", import.meta.url), "utf8");
    for (const [k, v] of Object.entries(STRINGS.te)) {
      const row = md.split("\n").find((l) => l.includes(`\`${k}\``));
      expect(row, k).toBeTruthy();
      expect(row).toContain(v.replace(/\|/g, "\\|"));
      expect(row).toContain("needs native-speaker review");
    }
  });
  it("HTML uses only keys that exist in the dictionaries", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    const keys = [...html.matchAll(/data-i18n(?:-placeholder|-aria)?="([^"]+)"/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(10);
    for (const k of keys) expect(STRINGS.en[k], k).toBeDefined();
  });
  it("HTML contains no hard-coded Telugu script (all Telugu lives in i18n.js)", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(/[ఀ-౿]/.test(html)).toBe(false);
  });
});
