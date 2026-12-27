import { describe, it, expect } from "vitest";
import { formatEventDate, formatEventTimeRange } from "../js/format.js";

describe("event date formatting (always shown in India time)", () => {
  it("formats dates in English and Telugu locales", () => {
    expect(formatEventDate("2027-02-13T06:30:00+05:30", "en")).toMatch(/13/);
    expect(formatEventDate("2027-02-13T06:30:00+05:30", "en")).toMatch(/February/);
    expect(formatEventDate("2027-02-13T06:30:00+05:30", "te")).toMatch(/13/);
  });
  it("uses Asia/Kolkata regardless of the viewer's timezone", () => {
    // 01:00 UTC is 06:30 IST
    expect(formatEventTimeRange("2027-02-13T01:00:00Z", "2027-02-13T04:30:00Z", "en")).toMatch(/6:30.*10:00/);
  });
});
