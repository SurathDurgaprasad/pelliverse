import { describe, it, expect } from "vitest";
import { calendarUrl, doorSVG, toranSVG } from "../js/art.js";

describe("shared artwork and calendar link", () => {
  it("builds a Google Calendar link in UTC with an encoded title and place", () => {
    const url = calendarUrl({ title: "Sravya & Kiran", starts_at: "2027-02-13T06:30:00+05:30", ends_at: "2027-02-13T10:00:00+05:30", location: "Kalyani Gardens, Rajahmundry" });
    expect(url.startsWith("https://calendar.google.com/calendar/render?action=TEMPLATE")).toBe(true);
    expect(url).toContain("dates=20270213T010000Z/20270213T043000Z");
    expect(url).toContain("text=Sravya%20%26%20Kiran");
    expect(url).toContain("location=Kalyani%20Gardens%2C%20Rajahmundry");
  });
  it("door and toran artwork is decorative SVG with no text (all Telugu lives in i18n.js)", () => {
    for (const svg of [doorSVG("l"), doorSVG("r"), toranSVG(600), toranSVG(1200)]) {
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).toContain('aria-hidden="true"');
      expect(/[ఀ-౿]/.test(svg)).toBe(false);
      expect(svg).not.toContain("<text");
    }
  });
});
