# Security baseline

The repository is public. Security must never depend on the code being secret.
This file is the baseline kept true in every pull request. The full review happens in M6, and earlier if anything here is not true.

## Who can change what

| Who | Can do | Control |
| --- | --- | --- |
| Moses | Everything | GitHub and Cloudflare accounts with two-step sign-in |
| Claude (builder) | Push branches and open pull requests | Must not be able to push to `main`; branch protection requires a pull request and Moses's approval |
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
| Cross-site requests | Origin check on every change | Security headers and CSP in M6 |
| Dependency attack | Few packages, lock file | Dependabot and `npm audit` |
| Personal data exposure | Minimal data, deletion route, retention limits | Privacy notice; deleting uploaded photos on account deletion (M4) |
| Moderator mistakes or abuse | Append-only audit log | Review process |

## Reporting a problem

Until a contact address exists, open a private security advisory on the GitHub repository. Do not post a vulnerability in a public issue.
