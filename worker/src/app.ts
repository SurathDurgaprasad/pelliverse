// Framework-free request router. All dependencies are injected so tests can use fakes.
// PelliVerse is free: the API only serves invitations and RSVPs. There are no payments.
import type { DataStore } from "./data.ts";
import { isPlausibleToken, validateRsvp } from "./validation.ts";

export interface AppEnv {
  /** Comma-separated browser origins allowed to call the API (CORS and the POST origin guard). */
  ALLOWED_ORIGINS?: string;
}

/** What /api/health reports. Booleans only: never a key, URL or count. */
export function healthStatus(_env: AppEnv, databaseConfigured: boolean) {
  return { ok: true, database: databaseConfigured };
}

export interface AppDeps {
  store: DataStore;
  env: AppEnv;
  /** Reported by /api/health. Defaults to true (a real or in-memory store was given). */
  databaseConfigured?: boolean;
}

class HttpError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error));
    this.status = status;
    this.body = body;
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, { error: "invalid_json" });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new HttpError(400, { error: "invalid_json" });
  return body as Record<string, unknown>;
}

export function allowedOrigins(env: AppEnv): string[] {
  return (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * Browser POSTs must be JSON and, when they carry an Origin, come from an allowed origin.
 * This blocks cross-site form posts (which cannot send application/json without a preflight).
 */
function checkBrowserPost(req: Request, env: AppEnv) {
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.toLowerCase().includes("application/json")) throw new HttpError(415, { error: "json_required" });
  const origin = req.headers.get("origin");
  if (origin && !allowedOrigins(env).includes(origin)) throw new HttpError(403, { error: "origin_not_allowed" });
}

function withCors(res: Response, req: Request, env: AppEnv): Response {
  const origin = req.headers.get("origin");
  if (origin && allowedOrigins(env).includes(origin)) {
    res.headers.set("access-control-allow-origin", origin);
    res.headers.set("vary", "origin");
    res.headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
    res.headers.set("access-control-allow-headers", "content-type");
    res.headers.set("access-control-max-age", "600");
  }
  return res;
}

export function createApp(deps: AppDeps): (req: Request) => Promise<Response> {
  const { store, env } = deps;
  const databaseConfigured = deps.databaseConfigured ?? true;

  async function guestFromToken(token: unknown) {
    if (!isPlausibleToken(token)) throw new HttpError(404, { error: "invite_not_found" });
    const guest = await store.getGuestByToken(token);
    if (!guest) throw new HttpError(404, { error: "invite_not_found" });
    return guest;
  }

  async function getInvite(token: string): Promise<Response> {
    const guest = await guestFromToken(token);
    const [wedding, events, rsvp] = await Promise.all([
      store.getWedding(guest.wedding_id),
      store.getEventsForGuest(guest.id),
      store.getRsvp(guest.id),
    ]);
    if (!wedding) throw new HttpError(404, { error: "invite_not_found" });
    return json(200, {
      guest: { display_name: guest.display_name, allowed_count: guest.allowed_count },
      wedding: { slug: wedding.slug, bride_name: wedding.bride_name, groom_name: wedding.groom_name, hashtag: wedding.hashtag },
      events: events.map((e) => ({
        kind: e.kind,
        starts_at: e.starts_at,
        ends_at: e.ends_at,
        venue_name: e.venue_name,
        venue_address: e.venue_address,
        map_url: e.map_url,
      })),
      rsvp: rsvp
        ? { attending: rsvp.attending, headcount: rsvp.headcount, meal: rsvp.meal, message: rsvp.message, updated_at: rsvp.updated_at }
        : null,
    });
  }

  async function postRsvp(req: Request): Promise<Response> {
    const body = await readJson(req);
    const guest = await guestFromToken(body.token);
    const result = validateRsvp(body, guest.allowed_count);
    if (!result.ok) return json(400, { error: "validation_failed", fields: result.errors });
    const saved = await store.upsertRsvp(guest.id, result.value);
    return json(200, {
      ok: true,
      rsvp: { attending: saved.attending, headcount: saved.headcount, meal: saved.meal, message: saved.message, updated_at: saved.updated_at },
    });
  }

  async function route(req: Request): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });

    const inviteMatch = pathname.match(/^\/api\/invite\/([^/]+)$/);
    if (inviteMatch) {
      if (req.method !== "GET") return json(405, { error: "method_not_allowed" });
      return getInvite(decodeURIComponent(inviteMatch[1]));
    }
    if (pathname === "/api/health") {
      if (req.method !== "GET") return json(405, { error: "method_not_allowed" });
      return json(200, healthStatus(env, databaseConfigured));
    }
    if (pathname === "/api/rsvp") {
      if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
      checkBrowserPost(req, env);
      return postRsvp(req);
    }
    return json(404, { error: "not_found" });
  }

  return async (req: Request) => {
    let res: Response;
    try {
      res = await route(req);
    } catch (err) {
      if (err instanceof HttpError) res = json(err.status, err.body);
      else {
        console.error("unhandled", err instanceof Error ? err.name : "unknown");
        res = json(500, { error: "internal_error" });
      }
    }
    return withCors(res, req, env);
  };
}
