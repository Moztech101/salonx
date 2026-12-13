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
- [x] Frontend build: React and TypeScript, bundled with esbuild into `public/`
- [x] Home: collage hero, search, category tiles, new listings, update cards
- [x] Search and browse by category and area
- [x] Listing: photos, call, WhatsApp, directions, hours, open state
- [x] Lazy-loaded map (MapLibre, OpenFreeMap tiles) that expands to full screen
- [x] Works on a small phone and a slow connection; keyboard and screen-reader labels
- [x] Launch-category setting hides the other three categories from the home page

### M3: Sign-in, contribution and moderation (Journey C)
- [x] Firebase sign-in (Google, email). Follow/Save prompt comes with M4 (the Follow and Save buttons)
- [x] Suggest form with duplicate check, photo resize on the phone, tracking code
- [x] Report form (needs the Turnstile site key)
- [x] Status page for a tracking code
- [x] Moderator screen: approve, reject, ask for more information, mark as already listed, handle reports, hide a listing, photo or post
- [ ] Still to do: merge a duplicate into the existing listing, and fix a wrong map pin
- [x] Photos reviewed with their thumbnails before approval

### M4: Accounts and engagement (Journey B)
- [x] Follow and Save buttons (finish after sign-in), saved and followed lists, updates, settings, interests
- [x] Reset personalisation; delete account (**decision pending:** what happens to photos the person uploaded)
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


## M5 status (2026-12-13)

Built: claim dialog on every listing (private proof photos), moderator Claims tab (records how the owner was verified; cannot approve your own claim), owner dashboard at /manage (open/closed status, description, landmark, phones, opening hours, news posts with photo, add photos, 30-day views/actions/followers). Checked end to end in a browser: claim, approval, private evidence (staff 200, anonymous 404), owner edits visible to visitors.
Still to do: menu and product editing by owners, editing or removing own posts, merging duplicate listings, fixing a wrong map pin, For-you recommendations.
