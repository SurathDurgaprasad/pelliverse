// Minimal Supabase (PostgREST) client over fetch, so the Worker needs no SDK.
import { HttpError } from './http.js';

export function supabase(env, fetchImpl = fetch) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) throw new HttpError(503, 'The database is not configured yet.');
  const base = env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/';
  const key = env.SUPABASE_SERVICE_KEY;
  const headers = { apikey: key, 'content-type': 'application/json' };
  // Legacy service_role keys are JWTs and also go in Authorization; new sb_secret_ keys go in apikey only.
  if (key.startsWith('eyJ')) headers.authorization = `Bearer ${key}`;

  async function call(method, table, { query = {}, body, prefer } = {}) {
    const url = new URL(base + table);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const res = await fetchImpl(url.toString(), {
      method,
      headers: prefer ? { ...headers, prefer } : headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('supabase', method, table, res.status, detail.slice(0, 300));
      if (res.status === 409) throw new HttpError(409, 'That already exists.');
      throw new HttpError(502, 'The database did not answer. Please try again.');
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }

  return {
    select: (table, query) => call('GET', table, { query }),
    insert: (table, row) => call('POST', table, { body: row, prefer: 'return=representation' }).then(r => r[0]),
    update: (table, query, patch) => call('PATCH', table, { query, body: patch, prefer: 'return=representation' }),
    upsert: (table, row, onConflict) => call('POST', table, { query: { on_conflict: onConflict }, body: row, prefer: 'resolution=merge-duplicates,return=representation' }).then(r => r[0])
  };
}
