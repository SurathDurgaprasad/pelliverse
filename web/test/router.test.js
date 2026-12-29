import { describe, it, expect } from "vitest";
import { tokenFromPath, tokenFromLocation, redirectForGuestPath } from "../js/router.js";

const TOK = "LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e";

describe("tokenFromPath", () => {
  it("extracts the token from /i/<token>, also under a sub-path such as /pelliverse/", () => {
    expect(tokenFromPath(`/i/${TOK}`)).toBe(TOK);
    expect(tokenFromPath(`/i/${TOK}/`)).toBe(TOK);
    expect(tokenFromPath(`/pelliverse/i/${TOK}`)).toBe(TOK);
  });
  it("returns null for the public page and malformed paths", () => {
    for (const p of ["/", "/index.html", "/i/", "/i/short", "/i/<script>alert(1)</script>aaaaaaaa"]) {
      expect(tokenFromPath(p), p).toBeNull();
    }
  });
});

describe("tokenFromLocation", () => {
  it("reads ?i=<token> first", () => {
    expect(tokenFromLocation({ pathname: "/pelliverse/", search: `?i=${TOK}` })).toBe(TOK);
  });
  it("rejects a malformed ?i= value instead of falling back to the path", () => {
    expect(tokenFromLocation({ pathname: `/i/${TOK}`, search: "?i=short" })).toBeNull();
    expect(tokenFromLocation({ pathname: "/", search: "?i=%3Cscript%3E" })).toBeNull();
  });
  it("still accepts the /i/<token> path", () => {
    expect(tokenFromLocation({ pathname: `/i/${TOK}`, search: "" })).toBe(TOK);
    expect(tokenFromLocation({ pathname: "/", search: "" })).toBeNull();
  });
});

describe("redirectForGuestPath (GitHub Pages 404.html)", () => {
  it("keeps the repository sub-path", () => {
    expect(redirectForGuestPath(`/pelliverse/i/${TOK}`)).toBe(`/pelliverse/?i=${TOK}`);
    expect(redirectForGuestPath(`/i/${TOK}/`)).toBe(`/?i=${TOK}`);
    expect(redirectForGuestPath("/pelliverse/nope")).toBeNull();
  });
});
