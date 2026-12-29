// Personal links: ./?i=<32-char base64url token>. The older /i/<token> form still works: servers and
// web/_redirects redirect it, and on GitHub Pages web/404.html does.
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

export function tokenFromPath(pathname) {
  const m = /\/i\/([A-Za-z0-9_-]{32})\/?$/.exec(pathname);
  return m ? m[1] : null;
}

export function tokenFromLocation(loc) {
  const q = new URLSearchParams(loc.search ?? "").get("i");
  if (q !== null) return TOKEN.test(q) ? q : null;
  return tokenFromPath(loc.pathname ?? "");
}

/** Where a /i/<token> path should go: the folder above /i/ with ?i=<token>, or null. */
export function redirectForGuestPath(pathname) {
  const m = /^(.*\/)i\/([A-Za-z0-9_-]{32})\/?$/.exec(pathname);
  return m ? `${m[1]}?i=${m[2]}` : null;
}
