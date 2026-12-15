// Security headers added to every response the Worker sends. Static pages get the same set from public/_headers.

/** The firm rules. These are safe for every page and are enforced. */
export const ENFORCED: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000',
  // Camera and microphone are never used; location only when the visitor taps "Use my location".
  'permissions-policy': 'camera=(), microphone=(), payment=(), geolocation=(self)',
  // "allow-popups" keeps the Google sign-in pop-up working.
  'cross-origin-opener-policy': 'same-origin-allow-popups',
};

/** What the page may load. Report-Only first: the browser logs breaches without breaking anything. */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline'",                     // the map library sets inline styles
  "img-src 'self' data: blob: https://tiles.openfreemap.org https://ibasemaps-api.arcgis.com https://*.googleusercontent.com https://upload.wikimedia.org",
  "font-src 'self' data:",
  "connect-src 'self' https://tiles.openfreemap.org https://ibasemaps-api.arcgis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com",
  "frame-src https://challenges.cloudflare.com https://*.firebaseapp.com https://accounts.google.com",
  "worker-src 'self' blob:",
  "child-src blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function secure(response: Response): Response {
  // Copy first: some responses (streams, redirects) have headers that cannot be changed.
  const out = new Response(response.body, response);
  for (const [k, v] of Object.entries(ENFORCED)) if (!out.headers.has(k)) out.headers.set(k, v);
  // JSON and images need no CSP; only pages do. Leave media served for <img> alone.
  if ((out.headers.get('content-type') ?? '').startsWith('text/html')) out.headers.set('content-security-policy-report-only', CSP);
  return out;
}
