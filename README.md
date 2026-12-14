# SaloneX (starter codebase, v0.1)

A discovery platform for businesses and places in Sierra Leone, built to fit Cloudflare's free plan.

## What is and is not here

| Part | State |
| --- | --- |
| Database schema (29 tables, plus search) | Written and tested |
| API (37 routes) and share-link page | Written; main user journeys tested |
| React screens | Home, search and listing pages built (milestone M2). Sign-in, suggest, saved and owner screens come later |
| Run on Wrangler, D1 and Cloudflare | **Not yet done.** Tests use Node's built-in SQLite as a stand-in |
| 10 ms processor limit | **Not yet measured** |

Your first job is milestone M1: run it with Wrangler, then on Cloudflare.

## Run it on your computer

You need a current Node 22 release (tested on 22.23.5).

```bash
npm install
cp .dev.vars.example .dev.vars   # on Windows, copy the file by hand
npm test
npm run typecheck
npm run db:local                 # creates the tables and starting data
npm run db:demo                  # two fictional listings; run once
npm run dev                      # builds the screens, then open http://localhost:8787
```

`npm install` also updates `package-lock.json`; commit that change. While editing screens, run `npm run build:watch` in a second terminal so the page rebuilds when you save.

If you set up the database before M2, hide the three categories that are not in the first release:

```bash
npx wrangler d1 execute salonex --local --command "UPDATE categories SET is_active = 0 WHERE id IN ('agriculture-produce','events-experiences','professional-services')"
```

**Home page photos:** put six licensed photos of Sierra Leone at `public/collage/1.jpg` to `6.jpg` (about 800 px wide, under 150 KB each). Until then the home page shows soft colour blocks.

Try `http://localhost:8787/api/search?q=demo`. If you later change the database IDs in `wrangler.jsonc`, run `db:local` again.

## Put it on Cloudflare

```bash
npx wrangler login
npx wrangler d1 create salonex
npx wrangler d1 create salonex-search
npx wrangler r2 bucket create salonex-media
```

1. Paste the two database IDs into `wrangler.jsonc`.
2. If you cannot enable R2, delete the `r2_buckets` block, create a KV namespace and bind it as `MEDIA_KV`.
3. In Firebase, switch on Google and Email/Password sign-in. Put the project ID in `wrangler.jsonc` and add your site address to the authorised domains.
4. In Cloudflare, create a Turnstile widget and keep its secret key.
5. Save the secrets and release:

```bash
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put RATE_SALT        # any long random text
npm run db:remote
npm run deploy                           # type check, tests, then deploy
```

The demo listings are for your computer only. Do not load them online.

### First administrator

There is no sign-in screen yet. Once you have built it and signed in once:

```bash
npx wrangler d1 execute salonex --remote --command "UPDATE users SET role='admin' WHERE email='you@example.com'"
```

## Layout

```
migrations/    main database, applied in number order
search/        search database (separate, because D1 cannot export full-text tables)
seed/          categories and areas; demo.sql is fictional
src/shared/    rules used by app and server (phone, names, duplicates, hours)
src/worker/    index.ts (routes), routes/ (features), lib/ (helpers)
src/web/       React app: pages/, components/, router, api; pendingIntent.ts for Follow/Save before sign-in
scripts/       build.mjs bundles src/web into public/assets (not committed)
test/          domain rules, database rules, user journeys
public/        static files
```

## Reading order, to understand the code

1. `src/worker/index.ts`: every route in one list.
2. `migrations/0002_listings_media.sql` and `0003_workflows.sql`: the rules the database enforces.
3. `test/journeys.test.ts`: the PRD's five journeys, step by step.
4. `src/shared/duplicates.ts`: a small, complete piece of business logic.

## Backups

```bash
npm run backup
```

This exports the main database only and blocks other requests while it runs. The file contains personal data. Search is rebuilt by a moderator calling `POST /api/admin/reindex`, repeating with `?after=<next>` until `next` is empty. Photo files are not backed up.

## Known gaps

- No merge tool for duplicates (FR-027), no recommendations (FR-050), no video.
- No route to edit menus or products (FR-015), or a listing's area or map pin.
- Managers cannot edit or remove their own posts and photos.
- Approving a correction changes only description, landmark, phone and WhatsApp.
- No reply path for "needs more information"; reporters are not told the outcome.
- No map of all businesses, no profile photos, no separate public photo bucket.
- Deleting an account does not delete that person's uploaded photos.
- No security headers yet, and no independent security review.

## Before launch

Check the area names in `seed/seed.sql` against an official list, publish a privacy notice, check the status of Sierra Leone's data protection bill, and restore a backup into a spare database to prove it works.


## Keys and settings (what is secret and what is not)

| Value | Secret? | Where it lives |
| --- | --- | --- |
| `TURNSTILE_SECRET` | **Secret** | `npx wrangler secret put TURNSTILE_SECRET` (never in a file or chat) |
| `RATE_SALT` | **Secret** | `npx wrangler secret put RATE_SALT` |
| Your Cloudflare and GitHub logins | **Secret** | Only you; never share them |
| `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN` | Public by design | `wrangler.jsonc` `vars`. In the Google Cloud console, restrict the API key to your website address |
| `TURNSTILE_SITE_KEY` | Public | `wrangler.jsonc` `vars` |
| `SATELLITE_API_KEY` (Esri) | Public, but restrict it | `wrangler.jsonc` `vars`; restrict it to your website address in the Esri dashboard |

In Firebase, turn on the Google and Email/Password sign-in methods, and add your `workers.dev` address under Authentication, Settings, Authorized domains.
Until the Firebase values are filled in, the sign-in box says sign-in is not switched on. Everything else keeps working.

## Making yourself the first moderator

Moderator rights are given only in the database, never from the website, so nobody can grant them to themselves.

1. Sign in to your deployed site once, so your account exists.
2. Run this with your own email (the one you signed in with):

```bash
npx wrangler d1 execute salonex --remote --command "UPDATE users SET role='admin' WHERE email='you@example.com'"
```

3. Refresh the site. A **Moderate** link appears in the header and opens the review screen.

Use `role='moderator'` for helpers who should review but not do admin tasks. Give this to as few people as possible, because moderators can see submitted phone numbers and photos.

## Test listings on the live site

16 clearly fictional listings (every name ends in "(Demo)") can be loaded so people can try search, browse and suggest:

```bash
npm run db:demo:remote          # add them (run once)
npm run db:demo:images:remote   # add their cover pictures (safe to repeat)
npm run db:demo:remove:remote   # take them all away again
```

They are generated by `node scripts/make-demo.mjs`. Never put a real business, phone number or person in these files; this repository is public.

## Satellite map (Esri)

The map shows a **Satellite** button when `SATELLITE_API_KEY` is set in `wrangler.jsonc`.
1. Create a free account at developers.arcgis.com and sign in.
2. Create an API key (Dashboard, API keys, New API key). Under privileges, choose **Basemaps** (static basemap tiles).
3. Under **Referrers**, add your site address, for example `https://salonex.lordmoturay.workers.dev`. This keeps others from using your key.
4. Put the key in `wrangler.jsonc` as `SATELLITE_API_KEY` and deploy.

## Importing real businesses (kept out of this repository)

Real listings are data, not code, so the files stay on your computer and never go into the public repo.

1. Put `real.sql` and `real_search.sql` in `seed/real/` (that folder is git-ignored).
2. Remove the demo places: `npm run db:demo:remove:remote`.
3. Load the real ones: `npm run db:real:load:remote`. Safe to repeat; each run replaces the previous import.
4. To take them all out again: `npm run db:real:remove:remote`.

Imported listings are "unclaimed" and show a notice that they come from public information. Owners claim them, and moderators confirm. To build a new import from a researched list: `node scripts/import-real.mjs path/to/data.mjs`.
