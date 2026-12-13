// Which screen to show for a web address. Pure functions, so they are easy to test.
export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'listing'; slug: string }
  | { name: 'suggest' }
  | { name: 'admin' }
  | { name: 'manage' }
  | { name: 'me' }
  | { name: 'track'; code: string | null }
  | { name: 'notfound' };

export function matchRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { name: 'home' };
  if (path === '/search') return { name: 'search' };
  if (path === '/suggest') return { name: 'suggest' };
  if (path === '/admin') return { name: 'admin' };
  if (path === '/manage') return { name: 'manage' };
  if (path === '/me') return { name: 'me' };
  if (path === '/track') return { name: 'track', code: null };
  const track = /^\/track\/([^/]+)$/.exec(path);
  if (track) return { name: 'track', code: decodeURIComponent(track[1]!) };
  const listing = /^\/b\/([^/]+)$/.exec(path);
  if (listing) return { name: 'listing', slug: decodeURIComponent(listing[1]!) };
  return { name: 'notfound' };
}

/** Builds "/search?category=food-dining" and leaves out empty values. */
export function searchPath(params: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const text = q.toString();
  return text ? `/search?${text}` : '/search';
}
