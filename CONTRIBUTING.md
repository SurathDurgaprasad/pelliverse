# Contributing to PelliVerse

Thanks for helping. Small, focused pull requests are easiest to review.

## Get going

```sh
git clone https://github.com/SurathDurgaprasad/pelliverse.git
cd pelliverse
npm run dev          # http://localhost:8787, nothing to install
npm install          # only needed for the tests and the type check
npm test
npm run typecheck
```

## Ground rules

- Keep the site a plain static site: HTML, CSS and ES modules in `web/`, no build step.
- Keep it free: no payments, trackers or paid services. Hosting must work on free plans.
- Never commit secrets (`.env`, API keys, Supabase service-role keys). Visitors' Claude keys stay in
  their own browser and must never reach a server of ours, a log or a URL.
- Add or update tests for what you change (`web/test/`, `worker/test/`).
- Use sentence case and plain words in the interface; buttons say what they do.

## Telugu text: native speakers wanted

Every Telugu string lives in `web/js/i18n.js` and was written by a non-native (AI-assisted) author.
[NATIVE_REVIEW.md](NATIVE_REVIEW.md) lists each one next to its intended English meaning. If you read
Telugu, corrections are the most valuable contribution: edit `web/js/i18n.js`, run
`npm run native-review` to regenerate the list, and say in the pull request which strings you checked.

## Reporting problems

Open an issue with what you did, what you expected and what happened. For a security problem, please
open an issue that asks for a private contact rather than posting details.
