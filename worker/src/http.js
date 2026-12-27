// Small HTTP helpers shared by the routes.
export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin'
};

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS, ...headers }
  });
}

export function errorResponse(err) {
  if (err instanceof HttpError) return json({ error: err.message, ...(err.extra || {}) }, err.status);
  console.error('unhandled', err && err.stack || err);
  return json({ error: 'Something went wrong. Please try again.' }, 500);
}

// Reads a request body with a hard size limit and returns the raw text.
export async function readText(req, limit = 16 * 1024) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > limit) throw new HttpError(413, 'Request is too large.');
  const text = await req.text();
  if (new TextEncoder().encode(text).length > limit) throw new HttpError(413, 'Request is too large.');
  return text;
}

export async function readJson(req, limit) {
  const ct = req.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw new HttpError(415, 'Send JSON.');
  const text = await readText(req, limit);
  try {
    const v = JSON.parse(text);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch { throw new HttpError(400, 'The request body is not valid JSON.'); }
}

// Blocks cross-site form posts: browsers always send Origin on POST.
export function checkOrigin(req, env) {
  const origin = req.headers.get('origin');
  if (!origin || !env.SITE_URL) return;
  if (origin !== new URL(env.SITE_URL).origin) throw new HttpError(403, 'This request came from another site.');
}
