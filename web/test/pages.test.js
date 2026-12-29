// Static checks on the HTML pages: every local file they load exists, paths are relative (GitHub Pages
// serves the site under /<repo>/), and nothing asks anyone to pay.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const PAGES = ["index.html", "make.html", "404.html"];
const read = (f) => readFileSync(join(WEB, f), "utf8");

describe("HTML pages", () => {
  for (const page of PAGES) {
    it(`${page}: local src/href files exist and use relative paths`, () => {
      const html = read(page);
      const refs = [...html.matchAll(/(?:src|href)="([^"#?]+)[^"]*"/g)].map((m) => m[1]).filter((r) => !/^(https?:|mailto:|about:)/.test(r));
      for (const r of refs) {
        expect(r.startsWith("/") && r !== "/", `${page}: ${r} must be relative`).toBe(false);
        const target = r === "./" || r === "/" ? "index.html" : r.replace(/^\.\//, "");
        expect(existsSync(join(WEB, target)), `${page}: ${r}`).toBe(true);
      }
    });
  }

  it("every module a page or module imports exists", () => {
    for (const f of readdirSync(join(WEB, "js"))) {
      for (const m of read(`js/${f}`).matchAll(/from "(\.\/[^"]+)"/g)) expect(existsSync(join(WEB, "js", m[1])), `${f} -> ${m[1]}`).toBe(true);
    }
  });

  it("no payment, checkout or pricing remains in the site", () => {
    const files = [...PAGES, "config.js", "css/styles.css", ...readdirSync(join(WEB, "js")).map((f) => `js/${f}`)];
    for (const f of files) {
      expect(read(f), f).not.toMatch(/razorpay|checkout|paywall|subscri|pricing|₹|\bpay securely\b|send gift/i);
    }
  });

  it("make.html has the key setting the brief asks for", () => {
    const html = read("make.html");
    expect(html).toMatch(/id="api-key" name="key" type="password"/);
    expect(html).toMatch(/<input type="checkbox" id="remember" name="remember" \/>/); // unticked by default
    expect(html).toContain("Your key stays in this browser. It is sent only with your own AI requests and is never stored on our server.");
    expect(html).toContain("https://platform.claude.com/settings/keys");
    expect(html).toContain("Template mode: add your Claude key for AI-written results.");
    expect(html).toContain("https://github.com/SurathDurgaprasad/pelliverse");
  });
});
