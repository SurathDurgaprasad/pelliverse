// Cloudflare Worker entry point. Wires real dependencies from environment bindings.
// Secrets come only from env (wrangler secrets / .dev.vars); nothing is hardcoded.
import { createApp, healthStatus, type AppEnv } from "./app.ts";
import { createRazorpayClient } from "./razorpay.ts";
import { SupabaseStore } from "./supabase-store.ts";

export interface Env extends AppEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
      // /api/health still answers, so a fresh deploy can be checked before secrets are set.
      const health = new URL(req.url).pathname === "/api/health";
      return new Response(JSON.stringify(health ? healthStatus(env, false) : { error: "database_not_configured" }), {
        status: health ? 200 : 503,
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    }
    const app = createApp({
      store: new SupabaseStore({ url: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY, fetch: fetch.bind(globalThis) }),
      razorpay: createRazorpayClient({
        keyId: env.RAZORPAY_KEY_ID ?? "",
        keySecret: env.RAZORPAY_KEY_SECRET ?? "",
        fetch: fetch.bind(globalThis),
      }),
      env,
    });
    return app(req);
  },
};
