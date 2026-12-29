// Tiny fetch wrapper: always resolves to { ok, status, data } so callers never throw on HTTP errors.
// With no API on the same site (GitHub Pages), it switches to the in-browser demo (demo-api.js).
import { createDemoApi } from "./demo-api.js";

/** "/api/x" on apiBase, or relative "api/x" so it works under a sub-path such as /pelliverse/. */
export function apiUrl(base, path) {
  return base ? base.replace(/\/+$/, "") + path : path.replace(/^\//, "");
}

export function createApi({ config = {}, fetchFn = (...a) => fetch(...a), demo = createDemoApi() } = {}) {
  const base = typeof config.apiBase === "string" ? config.apiBase.trim() : "";

  async function call(path, init) {
    try {
      const res = await fetchFn(apiUrl(base, path), { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
      let data = null;
      try { data = await res.json(); } catch { /* non-JSON body */ }
      return { ok: res.ok, status: res.status, data };
    } catch {
      return { ok: false, status: 0, data: null };
    }
  }

  let modeP;
  /** "server" or "demo". Demo only when no apiBase is set and nothing on this site answers /api/health. */
  function mode() {
    modeP ??= (async () => {
      if (config.demo === true) return "demo";
      if (config.demo === false || base) return "server";
      const h = await call("/api/health", { method: "GET" });
      return h.ok && h.data && h.data.ok === true ? "server" : h.status === 0 ? "server" : "demo";
    })();
    return modeP;
  }

  return {
    mode,
    get: async (path) => ((await mode()) === "demo" ? demo.get(path) : call(path, { method: "GET" })),
    post: async (path, body) => ((await mode()) === "demo" ? demo.post(path, body) : call(path, { method: "POST", body: JSON.stringify(body) })),
  };
}

export const api = createApi({ config: globalThis.PELLIVERSE_CONFIG ?? {} });
