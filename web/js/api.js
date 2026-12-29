// Tiny fetch wrapper: always resolves to { ok, status, data } so callers never throw on HTTP errors.
const base = () => document.querySelector('meta[name="pelliverse-api"]')?.content ?? "";

async function call(path, init) {
  try {
    const res = await fetch(base() + path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON body */ }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export const api = {
  get: (path) => call(path, { method: "GET" }),
  post: (path, body) => call(path, { method: "POST", body: JSON.stringify(body) }),
};
