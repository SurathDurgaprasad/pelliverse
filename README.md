# PelliVerse

**A free, open-source wedding invitation website in Telugu and English that guests open from WhatsApp.**

<!-- Add a screenshot here: docs/screenshot.png (the temple doors opening, and the invitation on a phone). -->

**Live demo:** coming soon (link placeholder)

Carved temple doors swing open in gold light onto the invitation: the couple under a mandapam, a live
countdown, the schedule of ceremonies, the venue with directions and a calendar link, and an RSVP form.
Every guest gets a personal link that greets them by name and shows only the events they are invited to.
A wording studio writes the Telugu and English invitation text, with your own Claude API key or a built-in
template. Nothing in it asks anyone for money.

The sample couple, Sravya and Kiran (13 February 2027, Rajahmundry), and every name, place and phone
number in the demo are made up.

## Features

- **Telugu and English**, switched with one tap. All Telugu lives in `web/js/i18n.js`.
- **The opening**: temple doors, gold light and falling petals, drawn in code (`web/js/art.js`); reduced
  motion is respected.
- **Personal guest links** `?i=<token>`: an unguessable 32-character token (192 random bits) per guest.
- **RSVP**: attending yes or no, head count capped at the guest's allowed count, meal preference and a
  blessing for the couple. Checked in the browser, again on the server, and by database constraints.
- **Blessings, not gifts**: the invitation asks for a few words in the RSVP, never for payment.
- **Wording studio** (`make.html`): invitation card text in Telugu and English plus a WhatsApp message,
  written by Claude with your key, or from the template without one.
- **Runs as a static site** on GitHub Pages. With no server it runs as a demo on the sample guests, and RSVPs
  stay in the visitor's browser. Add the free backend for real RSVPs.

## Bring your own Claude key

Only the wording studio uses AI. Open **make.html > Your Claude API key**, paste a key from
https://platform.claude.com/settings/keys and press **Save key**.

- The key stays in your browser: in `sessionStorage` (gone when the tab closes) unless you tick
  **Remember on this device**, which uses `localStorage`. **Remove key** deletes it from both.
- It is sent only with your own wording requests, straight from your browser to Anthropic's API through the
  official SDK (`@anthropic-ai/sdk`, loaded as an ES module from esm.sh with `dangerouslyAllowBrowser`).
  It never goes to a PelliVerse server, a log or a URL. The PelliVerse API has no AI step and never receives it.
- Usage is billed to **your own Anthropic account**.
- The model is `claude-opus-5-6` by default; change `model` in `web/config.js`.
- Without a key the studio works in **template mode** and says so on the page.

Claude's Telugu, like all Telugu in this project, should be read by a native speaker before you send it.

## Run it locally

Needs Node.js 22.18 or newer (it runs the TypeScript in `worker/` directly) and Git. Nothing to install.

```sh
git clone https://github.com/SurathDurgaprasad/pelliverse.git
cd pelliverse
npm run dev                   # http://localhost:8787
OFFLINE=1 npm run dev         # same, without loading Google Fonts (PowerShell: $env:OFFLINE=1; npm run dev)
```

The dev server serves `web/` and runs the real API handler against an in-memory copy of the sample wedding.
It prints the project page and two sample guest links:

- `/?i=LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e` (Lakshmi Aunty & Family, up to 4 people, all three events)
- `/?i=Rv5TqW8zNc2mHp7xLb4sYd9fGk1jVa3u` (Ravi Teja, 1 person, reception only)

`npm start` runs the same server the Render web service uses (port 7860, or `$PORT`; Supabase when
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, the in-memory demo otherwise). See
[.env.example](.env.example).

## Run the tests

```sh
npm install           # vitest, TypeScript and PGlite (dev dependencies only)
npm test              # all suites; no network calls
npm run typecheck
npm run check:sql     # optional: real PostgreSQL parser over the SQL (needs: pip install pglast)
```

See [TESTING.md](TESTING.md) for what each suite covers.

## Deploy for free

- **Front end on GitHub Pages**: `.github/workflows/pages.yml` publishes `web/` on every push to `main`
  once the repository is public and Pages is set to "GitHub Actions".
- **Backend on Render** (optional, for real personal links and RSVPs): `render.yaml` runs the `Dockerfile`
  (`server/node-server.mjs`) as a free Render web service. See the next section.
- **Cloudflare Worker** (optional alternative): `wrangler.toml`.

Step by step, with the free-plan caveats: [HOSTING.md](HOSTING.md).

## Deploy the backend free on Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/SurathDurgaprasad/pelliverse)

The site on GitHub Pages works on its own as a demo. The backend is only needed for real guest links and
RSVPs, and those also need a free Supabase database (its free plan needs no card).

1. Sign up at [render.com](https://render.com) with your GitHub account. No card is needed.
2. Press the button above, or in the Render dashboard choose **New > Blueprint**.
3. Pick this repository (`SurathDurgaprasad/pelliverse`). Render reads `render.yaml`: one free Docker web
   service named `pelliverse`, health check `/api/health`.
4. Press **Apply**. The first build takes a few minutes. Then open
   `https://pelliverse.onrender.com/api/health` (Render shows the exact address if the name was taken).
5. Optional, for real RSVPs: in the service's **Environment** tab add `SUPABASE_URL` and
   `SUPABASE_SERVICE_ROLE_KEY` (see [HOSTING.md](HOSTING.md)). Without them it runs the sample wedding in
   memory. `ALLOWED_ORIGINS` is optional too; the default allows `https://surathdurgaprasad.github.io`.

What the free plan means, as Render describes it (https://render.com/docs/free; limits can change):

- The service goes to sleep after 15 minutes without visitors. The next visit wakes it, which takes about
  a minute, so the first guest after a quiet spell waits a little.
- Each Render workspace gets 750 free hours a month, shared by all its free services. A sleeping service
  uses none.
- There is no lasting disk: files are lost on every restart, redeploy or sleep. That is why real RSVPs go to
  Supabase; in demo mode they reset.
- With no payment method on the account, Render pauses (suspends) free services when the hours run out
  instead of charging. **Don't add a payment method if you want it to stay free.**

Point the GitHub Pages front end at the backend: set `apiBase` in `web/config.js` to the service's address
and push to `main`. That push re-runs the **Deploy site to GitHub Pages** workflow (or run it from the
Actions tab).

```js
window.PELLIVERSE_CONFIG = { apiBase: "https://pelliverse.onrender.com", demo: "auto", model: "claude-opus-5-6" };
```

The backend never sees a Claude key (`USE_SERVER_KEY` is `"0"` in `render.yaml`): the wording studio calls
Anthropic from each visitor's browser with their own key.

## How it works

```
browser (web/)                          API (worker/src, same code on Node and Cloudflare)   Supabase (Postgres + RLS)
 index.html  invitation + RSVP  --fetch-->  app.ts  GET /api/invite/:token, POST /api/rsvp  --> weddings, guests, events,
  api.js     server or browser demo          validation.ts  server rules                        guest_events, rsvps
  demo-api.js sample guests in the browser   supabase-store.ts / memory-store.ts
 make.html   project page + wording studio
  wording.js  template, or Claude via @anthropic-ai/sdk  -->  api.anthropic.com (visitor's own key)
  claude-key.js key in session/localStorage
```

- `createApp({ store, env })` takes a `DataStore`: `SupabaseStore` in production, `MemoryStore` for the
  demo, the dev server and the tests.
- `GET /api/invite/:token` returns the guest's name, allowed count, their events and any existing RSVP,
  never the token or internal ids. `POST /api/rsvp` upserts one RSVP per guest. `GET /api/health` returns
  booleans only.
- Browser POSTs must be `application/json` and come from `ALLOWED_ORIGINS` (default for the Node server:
  `https://surathdurgaprasad.github.io` and localhost).
- Row level security is on for every table; the `anon` role has no privileges. Wedding hosts
  (`weddings.owner_id = auth.uid()`) can manage their guests and events and read RSVPs; only the API's
  service role writes RSVPs. A trigger enforces `headcount <= allowed_count`.

## Project structure

```
web/                static site (GitHub Pages): index.html, make.html, 404.html, config.js, css/, js/, test/
worker/src/         API handler, validation, Supabase and in-memory stores, Cloudflare entry (index.ts)
worker/test/        API, schema, RLS (PGlite), store and Node server tests
server/             node-server.mjs: plain Node server for Render (Dockerfile) and npm start
supabase/           migrations/ (schema + RLS) and seed.sql (made-up sample data)
scripts/            dev server, NATIVE_REVIEW.md generator, SQL parse check
render.yaml         Render Blueprint: the free Docker web service for the API
.github/workflows/  tests, GitHub Pages deploy
```

## Contributing

Pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). The most useful help is a native
Telugu speaker's review: all 78 Telugu strings are listed in [NATIVE_REVIEW.md](NATIVE_REVIEW.md) with the
status *needs native-speaker review*.

## Licence

[MIT](LICENSE). Copyright (c) 2026 Surath Durgaprasad.
