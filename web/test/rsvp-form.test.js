import { describe, it, expect } from "vitest";
import { validateRsvpForm, toPayload } from "../js/rsvp-form.js";

describe("client-side validateRsvpForm (mirrors server rules)", () => {
  const ok = { attending: "yes", headcount: "2", meal: "veg", message: "" };

  it("returns no errors for a valid attending form", () => {
    expect(validateRsvpForm(ok, 3)).toEqual({});
  });
  it("requires choosing yes or no", () => {
    expect(validateRsvpForm({ ...ok, attending: "" }, 3)).toEqual({ attending: "err.attending" });
  });
  it("caps headcount at the guest's allowed count", () => {
    expect(validateRsvpForm({ ...ok, headcount: "4" }, 3)).toEqual({ headcount: "err.headcount_max" });
  });
  it("rejects empty, zero and fractional headcount", () => {
    for (const headcount of ["", "0", "1.5", "abc"]) {
      expect(validateRsvpForm({ ...ok, headcount }, 3).headcount, headcount).toBe("err.headcount");
    }
  });
  it("requires a meal when attending", () => {
    expect(validateRsvpForm({ ...ok, meal: "" }, 3)).toEqual({ meal: "err.meal" });
  });
  it("skips headcount and meal checks when declining", () => {
    expect(validateRsvpForm({ attending: "no", headcount: "", meal: "", message: "" }, 3)).toEqual({});
  });
  it("limits the message to 500 characters", () => {
    expect(validateRsvpForm({ ...ok, message: "x".repeat(501) }, 3)).toEqual({ message: "err.message" });
  });
});

describe("toPayload", () => {
  it("builds the JSON body the API expects", () => {
    expect(toPayload("tok", { attending: "yes", headcount: "2", meal: "jain", message: " hi " })).toEqual({
      token: "tok", attending: true, headcount: 2, meal: "jain", message: "hi",
    });
  });
  it("sends headcount 0 and no meal when declining", () => {
    expect(toPayload("tok", { attending: "no", headcount: "3", meal: "veg", message: "" })).toEqual({
      token: "tok", attending: false, headcount: 0, meal: null, message: "",
    });
  });
});
