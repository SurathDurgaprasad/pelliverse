# Testing PelliVerse

## How to run

```sh
npm install          # dev dependencies: vitest, TypeScript, PGlite, type packages
npm test             # vitest run: web/test and worker/test
npm run typecheck    # tsc --noEmit for worker/src, then for worker/test
npm run check:sql    # optional: pglast (pip install pglast) parses every .sql file
```

The tests make **no network calls**. Supabase is replaced by the in-memory `DataStore`
(`worker/src/memory-store.ts`), by a fake `fetch` (`supabase-store.test.ts`), or by PGlite (PostgreSQL
compiled to WASM, in-process) for the schema and row-level-security tests. The Claude SDK is replaced by a
small fake module injected into `writeWithClaude`, so no key is ever needed and nothing is billed.

## What each suite covers

| Test file | Tests | Covers |
|---|---|---|
| web/test/api.test.js | 9 | Relative API paths for GitHub Pages; server vs browser-demo mode; the demo API's answers and rules |
| web/test/claude-key.test.js | 7 | Your Claude key: sessionStorage by default, localStorage only with Remember, Remove, malformed keys, blocked storage |
| web/test/wording.test.js | 14 | Wording studio: validation, template mode, prompt, parsing, key used only as the SDK credential (not in the prompt, errors or logs), refusal fallbacks, error advice |
| web/test/pages.test.js | 6 | Every file the pages load exists and is relative; no payment wording left; the key setting's required parts |
| web/test/router.test.js | 6 | `?i=<token>` and `/i/<token>` guest links, the 404.html redirect |
| web/test/rsvp-form.test.js | 9 | Client RSVP rules |
| web/test/i18n.test.js | 6 | Same keys in Telugu and English; every Telugu string listed in NATIVE_REVIEW.md; no Telugu in HTML |
| web/test/format.test.js, art.test.js | 4 | Dates in Asia/Kolkata; artwork and calendar link |
| worker/test/api.test.ts | 18 | Invite and RSVP routes, POST guard (415/403), CORS, health, 500 without leaking errors, former payment paths 404 |
| worker/test/node-server.test.ts | 5 | The Node server (Render and npm start): demo mode, CORS for the Pages origin, guest-link redirect, static files, no files outside web/ |
| worker/test/validation.test.ts | 11 | Server RSVP rules, token shape |
| worker/test/schema.test.ts | 7 | Tables, RLS on every table, no anon policy, no payment tables, seed data is fictional |
| worker/test/supabase-store.test.ts | 5 | PostgREST URLs, headers, upsert, generic errors |
| worker/test/rls.test.ts | 8 | Migration and seed on real Postgres (PGlite): anon, host and stranger access, constraints |
| worker/test/entry.test.ts, token.test.ts | 3 | Worker fails closed without Supabase; guest tokens |

## Run on 2026-12-29 (open-source conversion, branch `open-source`)

Linux, Node 22.24, **no `node_modules`** (installing packages was not allowed in that session), so vitest,
tsc and PGlite were not available. 16 of the 17 test files (110 tests) were run with Node's own test
runner and a small local stand-in for the vitest API (not committed): **110 passed, 0 failed**.

Not run: `worker/test/rls.test.ts` (needs PGlite), `npm test` itself, `npm run typecheck`, and
`scripts/check-sql.py`. The CI workflow (`.github/workflows/ci.yml`) runs `npm test` and `npm run typecheck`
on a clean runner.

Also checked by hand: `node --check` on every script in `web/js/`; the dev server and the Node server
(with only the files the Dockerfile copies) answered `/`, `/make.html`, `/api/health`, a guest invite, an
RSVP, the `/i/<token>` redirect and a CORS preflight from the GitHub Pages origin. No browser was available,
so the pages were not seen rendered or clicked through, and the browser call to Claude (esm.sh and
api.anthropic.com) was not exercised.
