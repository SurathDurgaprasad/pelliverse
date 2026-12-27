// Personal links look like /i/<32-char base64url token>.
export function tokenFromPath(pathname) {
  const m = /^\/i\/([A-Za-z0-9_-]{32})\/?$/.exec(pathname);
  return m ? m[1] : null;
}
