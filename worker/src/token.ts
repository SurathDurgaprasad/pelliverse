/** 24 random bytes -> 32 base64url chars (192 bits). Hard to guess, safe in URLs. */
export function generateGuestToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_");
}
