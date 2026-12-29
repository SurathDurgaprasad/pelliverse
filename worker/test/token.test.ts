import { describe, it, expect } from "vitest";
import { generateGuestToken } from "../src/token.ts";
import { isPlausibleToken } from "../src/validation.ts";

describe("generateGuestToken", () => {
  it("produces 32-char base64url tokens that pass isPlausibleToken", () => {
    const t = generateGuestToken();
    expect(t).toHaveLength(32);
    expect(isPlausibleToken(t)).toBe(true);
  });
  it("does not repeat across 1000 generations (192 bits of randomness)", () => {
    const set = new Set(Array.from({ length: 1000 }, () => generateGuestToken()));
    expect(set.size).toBe(1000);
  });
});
