# Decision log

Format: decision, reason, who decided, date. Change a decision by adding a new row that replaces it.

| # | Decision | Reason | Decided by | Date |
| --- | --- | --- | --- | --- |
| 1 | Host on Cloudflare's free plan: one Worker, static assets, D1 | Free tier fits a pilot; one platform to run | Moses, on Claude's proposal | 2026-11-27 |
| 2 | Two D1 databases: main and search | D1 cannot export a database with full-text tables | Claude | 2026-11-27 |
| 3 | Sign in with Firebase, then our own session cookie | The Worker never handles passwords; SMS not on the free plan | Claude | 2026-11-27 |
| 4 | Photos stored in R2; Workers KV stays supported as a fallback | Moses wants photos on from the start; R2 needs a payment method | Moses | 2026-12-12 |
| 5 | Launch categories: Food, Places, Shops, Fashion | Photo- and map-friendly; keeps early moderation manageable | Moses | 2026-12-12 |
| 6 | Visual direction: warm and elegant, large photos, subtle warm accents, not flag-green | Moses's brief | Moses | 2026-12-12 |
| 7 | One pull request per milestone | Moses's choice of review size | Moses | 2026-12-12 |
| 8 | Claude is architect and builder; Moses approves every merge and decides key questions | Moses's instruction | Moses | 2026-12-12 |
| 9 | Build the frontend with React, TypeScript and esbuild (no Vite) | Fewer dependencies, and the exact production build can be reproduced and tested in the cloud workspace | Claude | 2026-12-12 |

## Open questions for Moses

- Brand name, logo and domain
- Moderation hours and who moderates
- Evidence required for ownership claims (proposal: call back the listed number, optional photo)
- Whether video updates come after launch (proposal: yes)
