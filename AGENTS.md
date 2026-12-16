# Project rules

- Google Ads is off (`GOOGLE_ADS_ENABLED` in src/lib/googleAds.ts and `CA_GOOGLE_ADS` in index.html, kept equal by a test). When on, the tag loads only after the visitor's yes in CrimeAlert's own cookie box (components/CookieBanner) or outside the regions that need consent: from the inline script at the top of index.html head for a stored yes, so Google's tag check finds it, otherwise from loadGoogleAds(); the `data-google-ads` attribute keeps it from loading twice. Never in the iPhone app. AdSense only verifies the site (the `google-adsense-account` meta tag in index.html and public/ads.txt, kept equal by a test); no AdSense script, no ads and no Google cookie box.

## Working with the owner

- Reply in Swedish, short and simple. The owner is not a developer: say what changed and what they must do, not how.
- Each round of changes: commit, push to the session's `claude/` branch and open a PR (`gh api repos/aronleijon-wq/crimealert/pulls`). The owner merges and deploys in Lovable.
- End every reply about a merged change with what the owner must do in Lovable:
  - a new file in `supabase/migrations/`: run it (costs Lovable credits)
  - a changed edge function in `supabase/functions/<name>/` or `_shared/`: deploy that function (costs credits; say which)
  - anything else in `src/`: only Publish (free)
  - anything in `ios/`: a new app build too
- This cloud session cannot reach Supabase or polisen.se. For data, give the owner SQL to run in Lovable and work from the result they paste.

## Privacy and secrets

- Never put e-mail addresses, names or other personal data from pasted tables into commits, reports or replies.
- Keys and tokens go only into Lovable's secrets form (or the cloud session's secure credential form), never into the chat or the repo.
- Never print or commit user CSV exports.

## Code rules

- `supabase/functions/_shared/planFacts.ts` is the single source for prices, free limits, trial and invite days, Premium texts and offer dates. Never write those numbers in other files; import them.
- Edge functions are Deno; the site is React + Vite + Tailwind; the iPhone app (Capacitor, `ios/`) loads the same site, so check `isNativeApp()` before showing web-only things (Stripe, Google Ads, "Alla anmälda brott" in the menu).
- Illustrations live in `src/assets/illustrationer/*.webp`: night pictures have the base name, day pictures end in `-dag`. Keys are chosen in `illustrationKeys` (src/lib/eventIllustration.ts).
- Write UI text in Swedish, without em dashes, in short plain sentences.
- The build writes finished HTML for the start page, /guider and /kommun (src/prerender/pages.ts, run by `prerenderPages` in vite.config.ts), so crawlers read the text without the app. When the text on those pages changes, change it there too.

## Checks before pushing

- `npx eslint . --quiet`
- `npx tsc --noEmit -p tsconfig.app.json`
- `npx vitest run --pool=forks --poolOptions.forks.maxForks=2` (all tests; the default pool runs out of memory here)
- The same three run on every PR in `.github/workflows/checks.yml`. Fix a red check before asking the owner to merge.
