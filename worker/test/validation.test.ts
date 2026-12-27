import { describe, it, expect } from "vitest";
import { validateRsvp, validateGiftAmount, isPlausibleToken, MEAL_OPTIONS } from "../src/validation.ts";

const base = { token: "tok_x", attending: true, headcount: 2, meal: "veg", message: "Congrats!" };

describe("validateRsvp", () => {
  it("accepts a valid attending RSVP within the allowed count", () => {
    const r = validateRsvp(base, 3);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual({ attending: true, headcount: 2, meal: "veg", message: "Congrats!" });
  });

  it("rejects headcount above the guest's allowed count", () => {
    const r = validateRsvp({ ...base, headcount: 4 }, 3);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.headcount).toBe("exceeds_allowed");
  });

  it("rejects zero, negative, fractional and non-numeric headcount when attending", () => {
    for (const headcount of [0, -1, 1.5, "2", null]) {
      const r = validateRsvp({ ...base, headcount }, 3);
      expect(r.ok, String(headcount)).toBe(false);
    }
  });

  it("requires attending to be a boolean", () => {
    const r = validateRsvp({ ...base, attending: "yes" }, 3);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.attending).toBe("required");
  });

  it("requires a known meal preference when attending", () => {
    for (const meal of [undefined, "", "pizza"]) {
      const r = validateRsvp({ ...base, meal }, 3);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.meal).toBe("invalid");
    }
    expect(MEAL_OPTIONS).toEqual(["veg", "non_veg", "jain"]);
  });

  it("normalises a declined RSVP to headcount 0 and no meal", () => {
    const r = validateRsvp({ token: "t", attending: false, headcount: 5, meal: "pizza", message: "" }, 2);
    expect(r).toEqual({ ok: true, value: { attending: false, headcount: 0, meal: null, message: "" } });
  });

  it("trims the message and rejects messages over 500 characters", () => {
    const ok = validateRsvp({ ...base, message: "  hello  " }, 3);
    expect(ok.ok && ok.value.message).toBe("hello");
    const bad = validateRsvp({ ...base, message: "x".repeat(501) }, 3);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.message).toBe("too_long");
  });

  it("treats a missing message as empty", () => {
    const r = validateRsvp({ ...base, message: undefined }, 3);
    expect(r.ok && r.value.message).toBe("");
  });

  it("rejects a non-object body", () => {
    expect(validateRsvp(null, 3).ok).toBe(false);
    expect(validateRsvp("hi", 3).ok).toBe(false);
  });
});

describe("validateGiftAmount", () => {
  it("accepts whole rupees between 101 and 100000", () => {
    expect(validateGiftAmount(101)).toEqual({ ok: true, rupees: 101 });
    expect(validateGiftAmount(100000)).toEqual({ ok: true, rupees: 100000 });
  });
  it("rejects too small, too large, fractional and non-number amounts", () => {
    for (const a of [0, 100, 100001, 250.5, "500", null, Number.NaN]) {
      expect(validateGiftAmount(a).ok, String(a)).toBe(false);
    }
  });
});

describe("isPlausibleToken", () => {
  it("accepts 32-char base64url tokens", () => {
    expect(isPlausibleToken("Q2xhdWRlUGVsbGl2ZXJzZVRva2VuMDAx")).toBe(true);
  });
  it("rejects short, long or unsafe tokens before any DB lookup", () => {
    for (const t of ["", "abc", "a".repeat(33), "../../etc/passwd_aaaaaaaaaaaaaaa", "Q2xhdWRlUGVsbGl2ZXJzZVRva2VuMD%1"]) {
      expect(isPlausibleToken(t), t).toBe(false);
    }
  });
});
