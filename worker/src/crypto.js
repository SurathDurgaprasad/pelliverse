// HMAC helpers on the Web Crypto API (available in Workers and Node 20+).
const enc = new TextEncoder();

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function hmacHex(secret, message) {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(message));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Constant-time string comparison.
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0);
  return diff === 0;
}

// Short, stable, unguessable token for a guest's personal link.
export async function guestToken(secret, slug, name) {
  const hex = await hmacHex(secret, `${slug}|${name.trim().toLowerCase()}`);
  return BigInt('0x' + hex.slice(0, 16)).toString(36).padStart(12, '0').slice(0, 12);
}
