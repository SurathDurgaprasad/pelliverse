import { describe, it, expect } from "vitest";
import { createKeyStore, checkKeyShape, KEY_NAME } from "../js/claude-key.js";

const FAKE = ["sk", "ant", "test", "0".repeat(26)].join("-"); // fake, built at run time
function memStorage() {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

describe("checkKeyShape", () => {
  it("accepts a Claude-shaped key and trims it", () => {
    expect(checkKeyShape(`  ${FAKE} `)).toEqual({ ok: true, key: FAKE });
  });
  it("explains how to fix an empty or wrong-looking key", () => {
    expect(checkKeyShape("").error).toContain("Paste");
    expect(checkKeyShape("sk-proj-abc").error).toContain("sk-ant-");
    expect(checkKeyShape("sk-ant-has space inside 12345").ok).toBe(false);
  });
});

describe("createKeyStore", () => {
  it("keeps the key for this tab only (sessionStorage) unless Remember is ticked", () => {
    const session = memStorage();
    const local = memStorage();
    const store = createKeyStore({ session, local });
    expect(store.load()).toBeNull();
    expect(store.save(FAKE, false)).toEqual({ ok: true });
    expect(session.m.get(KEY_NAME)).toBe(FAKE);
    expect(local.m.has(KEY_NAME)).toBe(false);
    expect(store.load()).toEqual({ key: FAKE, remembered: false });
  });

  it("moves the key to localStorage when Remember is ticked, and back", () => {
    const session = memStorage();
    const local = memStorage();
    const store = createKeyStore({ session, local });
    store.save(FAKE, true);
    expect(local.m.get(KEY_NAME)).toBe(FAKE);
    expect(session.m.has(KEY_NAME)).toBe(false);
    expect(store.load()).toEqual({ key: FAKE, remembered: true });
    store.save(FAKE, false);
    expect(local.m.has(KEY_NAME)).toBe(false);
    expect(store.load()?.remembered).toBe(false);
  });

  it("Remove forgets the key everywhere", () => {
    const session = memStorage();
    const local = memStorage();
    const store = createKeyStore({ session, local });
    store.save(FAKE, true);
    store.clear();
    expect(store.load()).toBeNull();
    expect(session.m.size + local.m.size).toBe(0);
  });

  it("does not store a malformed key", () => {
    const session = memStorage();
    const store = createKeyStore({ session, local: memStorage() });
    expect(store.save("not-a-key", false).ok).toBe(false);
    expect(session.m.size).toBe(0);
  });

  it("still works for this page when storage is blocked", () => {
    const blocked = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } };
    const store = createKeyStore({ session: blocked, local: blocked });
    expect(store.save(FAKE, false).ok).toBe(true);
    expect(store.load()?.key).toBe(FAKE);
  });
});
