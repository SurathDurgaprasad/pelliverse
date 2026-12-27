import { describe, it, expect } from "vitest";
import { tokenFromPath } from "../js/router.js";

describe("tokenFromPath", () => {
  it("extracts the token from /i/<token>", () => {
    expect(tokenFromPath("/i/LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e")).toBe("LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e");
    expect(tokenFromPath("/i/LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e/")).toBe("LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e");
  });
  it("returns null for the public page and malformed paths", () => {
    for (const p of ["/", "/index.html", "/i/", "/i/short", "/i/<script>alert(1)</script>aaaaaaaa"]) {
      expect(tokenFromPath(p), p).toBeNull();
    }
  });
});
