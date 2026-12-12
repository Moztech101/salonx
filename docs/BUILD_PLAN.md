# SaloneX build plan

Status: proposed by the architect (Claude), approved by Moses one pull request at a time.
Each milestone is one pull request, or a short chain of them if it grows too large to review.

## Where things stand

- Backend and database: written, 20 local tests pass. Applied to Cloudflare in M1.
- Screens: not built. `public/index.html` is a placeholder.
- Launch categories: Food & Dining, Places & Getaways, Shops & Products, Fashion & Beauty. The other three stay in the database, hidden from the home page.

## Milestones

### M1: Backend on Cloudflare (Moses runs the commands)
- [ ] PR 1 merged (real database IDs, R2 binding kept)
- [ ] R2 enabled and the `salonex-media` bucket created
- [ ] `npm run db:remote` and `npm run deploy` succeed
- [ ] `/api/home` online returns the categories
- [ ] CPU time per request checked in the dashboard (target: under 10 ms)

### M2: Public discovery (Journey A)
- [ ] Frontend build: React and TypeScript, bundled with esbuild into `public/`
- [ ] Home: collage hero, search, category tiles, new listings, update cards
- [ ] Search and browse by category and area
- [ ] Listing: photos, call, WhatsApp, directions, hours, open state, report
- [ ] Lazy-loaded map (MapLibre, OpenFreeMap tiles) that expands to full screen
- [ ] Works on a small phone and a slow connection; keyboard and screen-reader labels
- [ ] Launch-category setting hides the other three categories from the home page

### M3: Sign-in, contribution and moderation (Journey C)
- [ ] Firebase sign-in (Google, email) and the Follow/Save sign-in prompt
- [ ] Suggest form with duplicate check, photo resize on the phone, tracking code
- [ ] Status page for a tracking code
- [ ] Moderator queue: approve, reject, ask for more information, merge duplicates, fix map pins
- [ ] Photos reviewed with their thumbnails before approval

### M4: Accounts and engagement (Journey B)
- [ ] Saved and followed lists, notifications, settings, interests
- [ ] Reset personalisation; delete account including uploaded photos
- [ ] First recommendation rules, with a plain-language explanation (FR-050 and FR-051)

### M5: Ownership and updates (Journeys D and E)
- [ ] Claim flow with evidence upload
- [ ] Dashboard: edit listing, hours, presence, photos, items, updates; edit and remove own posts
- [ ] Metrics: views, follows, contact actions

### M6: Launch readiness
- [ ] Security headers, security review, dependency audit
- [ ] Privacy notice and terms; check status of Sierra Leone's data protection bill
- [ ] Own domain; public photo bucket if the request limit needs it
- [ ] Backup restore tested; moderator named; response target agreed

## Rules for every pull request

1. Small enough to review in one sitting, with a description of what changed and why.
2. Type check and tests pass. New behaviour has a test.
3. No secrets, real personal data or real business data in the repository.
4. The pull request says what was and was not tested.
