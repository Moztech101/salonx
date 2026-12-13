# Security baseline

The repository is public. Security must never depend on the code being secret.
This file is the baseline kept true in every pull request. The full review happens in M6, and earlier if anything here is not true.

## Who can change what

| Who | Can do | Control |
| --- | --- | --- |
| Moses | Everything | GitHub and Cloudflare accounts with two-step sign-in |
| Claude (builder) | Writes code, opens pull requests and, while Moses has delegated it (from 2026-12-12), merges them to `main` | Every change still goes through a pull request, so the history shows what changed. Moses can withdraw this at any time and turn on branch protection so his approval is required |
| Anyone else | Read the code | Public repository |

## Rules

- No secret in the repository, ever: `.dev.vars` and backups are ignored; secrets live in Cloudflare (`wrangler secret put`). A leaked secret is replaced, not just deleted.
- Database IDs and the Firebase project ID are not secrets.
- No real personal data or real business data in the repository. Demo data is fictional.
- Every database query uses bound parameters; user text is never joined into SQL.
- Every management and moderator route checks permission on the server.
- Rendering uses React's normal escaping. No raw HTML from users.
- New dependencies are kept few, are named in the pull request, and the lock file is committed.

## Threats to track

| Threat | Current defence | Still to do |
| --- | --- | --- |
| Leaked key or password | Ignored files, secrets only in Cloudflare | Turn on GitHub secret scanning |
| Unreviewed code reaching production | Pull requests | Turn on branch protection (Moses) |
| Account takeover | Firebase; confirmed email required; short-lived tokens | Advise two-step sign-in for moderators |
| False ownership claims | Evidence and a moderator; database blocks self-approval | Written verification standard |
| Spam and fake listings | Turnstile, rate limits, moderation queue | Watch limits against shared mobile addresses |
| Bad uploads | Size cap, JPEG/WebP only, metadata refused, reviewed before public | Full image re-check at launch |
| Cross-site requests | Origin check on every change; `x-frame-options: DENY` | none |
| Injected scripts (XSS) | React escaping; no raw HTML | Switch the CSP from report-only to enforced (steps below) |
| Clickjacking, content sniffing, downgrade | Security headers on every response and static page (`src/worker/lib/headers.ts`, `public/_headers`) | none |
| Flooding (DDoS, request or database-quota exhaustion) | Cloudflare absorbs network attacks. Per-address limits in the Worker. Turnstile on forms | Cloudflare rate-limit rule and Bot Fight Mode (Moses, below) |
| Dependency attack | Few packages, lock file | Dependabot and `npm audit` |
| Personal data exposure | Minimal data, deletion route, retention limits | Privacy notice; deleting uploaded photos on account deletion (M4) |
| Moderator mistakes or abuse | Append-only audit log | Review process |

## Reporting a problem

Until a contact address exists, open a private security advisory on the GitHub repository. Do not post a vulnerability in a public issue.

## Injection review (2026-12-13)

Every route was checked. All values reach the database through bound `?` parameters. The few SQL pieces built from text are fixed lists (the stats column, the follows/saved table name, the delete-account table list) or `?` placeholders joined by commas. No visitor-supplied text becomes SQL. A test sends injection strings to search and browse and checks the tables survive.

## Things only Moses can switch on (Cloudflare and GitHub)

1. **Rate-limit rule.** Cloudflare dashboard, your site, Security, WAF, Rate limiting rules. Create one rule: if the path starts with `/api/`, allow 100 requests per minute per address, otherwise block for a minute. The free plan allows one rule. This stops a flood before it uses your free Worker and database quota.
2. **Bot Fight Mode.** Security, Bots, turn on Bot Fight Mode.
3. **Two-step sign-in** on GitHub, Cloudflare, Firebase/Google and Esri accounts. These accounts control everything.
4. **GitHub secret scanning and Dependabot.** Repository Settings, Code security, enable both.
5. **Restrict the Firebase key** in Google Cloud Console, APIs and Services, Credentials: allow only your site address.
6. **Esri key**: confirm Referrers lists only your site address.

## Turning the content security policy on

The policy ships as `content-security-policy-report-only`: the browser logs what it would block, and nothing breaks. After deploying:

1. Open the live site, press F12, open **Console**.
2. Sign in with Google, open a listing, switch the map to Satellite, and send the suggest form.
3. If the console shows no "Content Security Policy" messages, tell Claude. It will change the header name to `content-security-policy` in `headers.ts` and `_headers`.
4. If messages appear, paste them as text; the allow-list needs one more address.
