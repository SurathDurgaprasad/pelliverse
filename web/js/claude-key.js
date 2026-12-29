// The visitor's own Claude API key ("bring your own key"). It stays in this browser: sessionStorage by
// default (gone when the tab closes), localStorage only when "Remember on this device" is ticked.
// It is never logged, never put in a URL and never sent anywhere except Anthropic's API, with the
// visitor's own requests.
export const KEY_NAME = "pelliverse.claudeKey";

/** Loose shape check only; Anthropic decides whether the key works. */
export function checkKeyShape(raw) {
  const key = String(raw ?? "").trim();
  if (!key) return { ok: false, error: "Paste your Claude API key." };
  if (/\s/.test(key) || !key.startsWith("sk-ant-") || key.length < 24) {
    return { ok: false, error: "This doesn't look like a Claude API key. Keys start with sk-ant- and have no spaces." };
  }
  return { ok: true, key };
}

function safe(getStorage) {
  try { return getStorage() ?? null; } catch { return null; }
}

export function createKeyStore({ session = safe(() => globalThis.sessionStorage), local = safe(() => globalThis.localStorage) } = {}) {
  const get = (s) => { try { return s?.getItem(KEY_NAME) ?? null; } catch { return null; } };
  const del = (s) => { try { s?.removeItem(KEY_NAME); } catch { /* storage off */ } };
  let memory = null; // used when the browser blocks storage

  return {
    /** { key, remembered } or null */
    load() {
      const l = get(local);
      if (l) return { key: l, remembered: true };
      const s = get(session) ?? memory;
      return s ? { key: s, remembered: false } : null;
    },
    save(raw, remember) {
      const shape = checkKeyShape(raw);
      if (!shape.ok) return shape;
      del(session);
      del(local);
      memory = null;
      try {
        (remember ? local : session)?.setItem(KEY_NAME, shape.key);
        if (!(remember ? local : session)) memory = shape.key;
      } catch {
        memory = shape.key; // kept for this page only
      }
      return { ok: true };
    },
    clear() {
      del(session);
      del(local);
      memory = null;
    },
  };
}
