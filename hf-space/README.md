---
title: PelliVerse
emoji: 🪔
colorFrom: red
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
license: mit
short_description: Telugu and English wedding invitation site and RSVP API
---

# PelliVerse

Free, open-source wedding invitation website in Telugu and English, with personal guest links and RSVP.
This Space runs the invitation API (`/api/invite/:token`, `/api/rsvp`, `/api/health`) and serves the site.

- **Without settings** it runs a demo with the made-up sample wedding (Sravya and Kiran) in memory.
  RSVPs are lost whenever the Space restarts or sleeps.
- **For a real wedding**, add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as Space secrets
  (a free Supabase project with `supabase/migrations/*.sql` applied).
- `ALLOWED_ORIGINS` (optional variable): browser origins allowed to call the API. Default:
  `https://surathdurgaprasad.github.io` and localhost.

Point the GitHub Pages front end at this Space by setting `apiBase` in `web/config.js` to the Space's
`https://<user>-<space>.hf.space` address.

Source, docs and licence: https://github.com/SurathDurgaprasad/pelliverse
