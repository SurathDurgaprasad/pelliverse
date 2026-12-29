# Hosting PelliVerse for free

Everything here runs on free plans that need no card. Pick the setup that fits.

| Setup | What guests get | Accounts |
|---|---|---|
| **A. GitHub Pages only** | The full invitation as a demo. RSVPs stay in each guest's own browser, so the couple never sees them | GitHub |
| **B. GitHub Pages + Render** | Real personal links and RSVPs (with Supabase), served by the Node server on a free Render web service | GitHub, Render, Supabase |
| **C. Cloudflare Worker (optional)** | Site and API on one Cloudflare Worker, with Supabase | Cloudflare, Supabase |

Free-plan notes, as the services describe them (check their pages, limits change): a free Render web
service sleeps after 15 minutes without traffic and takes about a minute to wake on the next visit; it has
750 free hours a month per workspace (a sleeping service uses none) and no lasting disk; with no payment
method on the account Render suspends it when the hours run out instead of charging, so don't add one if
you want it to stay free (https://render.com/docs/free). A free Supabase project pauses after about a week without activity and has to be restored from
its dashboard. For a wedding, open the site now and then in the weeks before, or both will be awake.

## A. GitHub Pages

1. Make the repository public (Pages on private repositories needs a paid plan).
2. Settings > Pages > Build and deployment > Source: **GitHub Actions**.
3. Push to `main` (or run **Deploy site to GitHub Pages** from the Actions tab). The workflow copies
   `web/` (without `web/test/`) and publishes it at `https://<user>.github.io/pelliverse/`.

All paths are relative, so the site works under `/pelliverse/`. Guest links look like
`https://<user>.github.io/pelliverse/?i=<token>`; old `/i/<token>` links are redirected by `web/404.html`.
With `apiBase` empty in `web/config.js` and no API on Pages, the invitation runs on the sample guests in
the browser and says so on the page.

## B. Render for the API

1. Create a free Supabase project. In its SQL editor run `supabase/migrations/20261227000000_init.sql`.
   Add your wedding, events and guests (see `supabase/seed.sql` for the shape; it is made-up demo data, so do
   not load it into a real project). Make guest tokens with `generateGuestToken()` from `worker/src/token.ts`.
2. Sign up at render.com with GitHub (no card). Use the **Deploy to Render** button in the README, or
   **New > Blueprint**, pick this repository and press **Apply**. `render.yaml` creates one free Docker web
   service (`pelliverse`) that builds the `Dockerfile`, listens on Render's `$PORT`, checks `/api/health` and
   redeploys on every push to `main`.
3. In the service's **Environment** tab, add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (mark them
   secret; never put them in `render.yaml`). Optionally add `ALLOWED_ORIGINS` (default:
   `https://surathdurgaprasad.github.io` and localhost; add your own Pages origin if your GitHub user name is
   different).
4. Check `https://pelliverse.onrender.com/api/health` (or the address Render shows): `database` is `true`
   once Supabase is set.
5. Set `apiBase` in `web/config.js` to that address and push to `main`; the push re-runs the GitHub Pages
   workflow.

Without the Supabase values the service still runs, with the sample wedding in memory (RSVPs are lost when it
restarts, redeploys or sleeps).

The API never sees a Claude key: the wording studio calls Anthropic from the visitor's browser.

## C. Cloudflare Worker (optional)

`wrangler.toml` serves `web/` and the API from one Worker on Cloudflare's free plan. Wrangler is not a
dependency here; `npx wrangler@4` fetches it on your machine.

```sh
npx wrangler@4 login
npx wrangler@4 secret put SUPABASE_URL
npx wrangler@4 secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler@4 deploy
```

Add your site's origin to `ALLOWED_ORIGINS` in `wrangler.toml` first. `web/_redirects` maps `/i/<token>`
to `/?i=<token>` and `web/_headers` adds security headers there.

## Before real guests get links

- Have a native speaker check the Telugu ([NATIVE_REVIEW.md](NATIVE_REVIEW.md)).
- Replace the sample names, dates, venue and phone number in `web/js/i18n.js` and `web/js/site-data.js`.
- Guest names and RSVPs are personal data: keep the Supabase service-role key secret and the repository free
  of real guest lists.
