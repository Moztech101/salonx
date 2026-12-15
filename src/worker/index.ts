import { secure } from './lib/headers';
import type { Env } from './env';
import { cleanup } from './lib/cleanup';
import { HttpError, json, type Ctx, type Handler } from './lib/http';
import { currentUser, readToken } from './lib/session';
import * as account from './routes/account';
import * as admin from './routes/admin';
import * as banners from './routes/banners';
import * as contribute from './routes/contribute';
import * as manage from './routes/manage';
import * as pub from './routes/public';

const routes: [string, string, Handler][] = [
  ['GET', '/api/home', pub.home],
  ['GET', '/api/config', pub.config],
  ['GET', '/api/reference', pub.reference],
  ['GET', '/api/businesses', pub.browse],
  ['GET', '/api/businesses/:slug', pub.listing],
  ['GET', '/api/search', pub.search],
  ['POST', '/api/events', pub.event],
  ['POST', '/api/duplicates', contribute.duplicates],
  ['POST', '/api/submissions', contribute.submit],
  ['GET', '/api/submissions/:code', contribute.submissionStatus],
  ['POST', '/api/reports', contribute.report],
  ['POST', '/api/claims', contribute.claim],
  ['POST', '/api/media', contribute.upload],
  ['PUT', '/api/media/:id/thumb', contribute.uploadThumb],
  ['GET', '/media/:id', contribute.serveMedia],
  ['GET', '/media/:id/thumb', contribute.serveMedia],
  ['POST', '/api/auth/session', account.signIn],
  ['DELETE', '/api/auth/session', account.signOut],
  ['GET', '/api/me', account.me],
  ['PATCH', '/api/me', account.updateMe],
  ['DELETE', '/api/me', account.deleteMe],
  ['GET', '/api/me/library', account.library],
  ['GET', '/api/me/notifications', account.notifications],
  ['POST', '/api/me/notifications/seen', account.markSeen],
  ['PUT', '/api/me/:list/:id', account.addToList],
  ['DELETE', '/api/me/:list/:id', account.removeFromList],
  ['GET', '/api/manage/businesses', manage.myBusinesses],
  ['PATCH', '/api/manage/businesses/:id', manage.edit],
  ['PUT', '/api/manage/businesses/:id/presence', manage.presence],
  ['GET', '/api/manage/businesses/:id/photos', manage.listPhotos],
  ['POST', '/api/manage/businesses/:id/photos', manage.addPhoto],
  ['PUT', '/api/manage/businesses/:id/photos/order', manage.orderPhotos],
  ['POST', '/api/manage/businesses/:id/photos/:mediaId/cover', manage.setCover],
  ['DELETE', '/api/manage/businesses/:id/photos/:mediaId', manage.removePhoto],
  ['POST', '/api/manage/businesses/:id/updates', manage.postUpdate],
  ['GET', '/api/admin/queue', admin.queue],
  ['POST', '/api/admin/submissions/:id', admin.decideSubmission],
  ['POST', '/api/admin/claims/:id', admin.decideClaim],
  ['POST', '/api/admin/reports/:id', admin.decideReport],
  ['POST', '/api/admin/businesses/:id/status', admin.setStatus],
  ['POST', '/api/admin/content/:type/:id', admin.moderateContent],
  ['POST', '/api/admin/reindex', admin.reindex],
  ['GET', '/api/admin/banners', banners.list],
  ['POST', '/api/admin/banners', banners.add],
  ['PATCH', '/api/admin/banners/:id', banners.edit],
  ['DELETE', '/api/admin/banners/:id', banners.remove],
];

const compiled = routes.map(([method, path, handler]) => ({
  method, handler, pattern: new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
}));

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Listing links shared on WhatsApp need a title and photo in the HTML itself. */
async function sharePage(request: Request, env: Env, slug: string): Promise<Response> {
  if (!env.ASSETS) return new Response('Not found', { status: 404 });
  const page = await env.ASSETS.fetch(new Request(new URL('/', request.url)));
  const b = await env.DB.prepare(
    `SELECT b.name, b.description, (SELECT m.id FROM business_media bm JOIN media m ON m.id = bm.media_id
       WHERE bm.business_id = b.id AND m.moderation_state = 'approved' AND m.deleted_at IS NULL ORDER BY bm.is_cover DESC LIMIT 1) AS photo
     FROM businesses b WHERE b.slug = ? AND b.listing_status = 'published'`,
  ).bind(slug).first<{ name: string; description: string; photo: string | null }>();
  let html = await page.text();
  if (b) {
    const origin = new URL(request.url).origin;
    const title = escapeHtml(`${b.name} | SaloneX`), about = escapeHtml(b.description.slice(0, 160));
    const tags = `<meta property="og:title" content="${title}"><meta property="og:description" content="${about}">` +
      (b.photo ? `<meta property="og:image" content="${origin}/media/${b.photo}">` : '') + `<meta name="description" content="${about}">`;
    html = html.replace(/<title>.*?<\/title>/s, () => `<title>${title}</title>`).replace('</head>', () => `${tags}</head>`);
  }
  return new Response(html, { status: b ? 200 : 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

const handle = async (request: Request, env: Env): Promise<Response> => {
    const url = new URL(request.url);
    try {
      const share = /^\/b\/([^/]+)$/.exec(url.pathname);
      if (share && request.method === 'GET') return await sharePage(request, env, share[1]!);

      // Block cross-site form posts: a browser sends Origin on every request that changes data.
      if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('origin') !== url.origin) {
        throw new HttpError(403, 'Request blocked');
      }
      for (const route of compiled) {
        const found = route.method === request.method && route.pattern.exec(url.pathname);
        if (!found) continue;
        const now = Math.floor(Date.now() / 1000);
        const ctx: Ctx = { request, env, url, now, params: { ...found.groups },
          user: readToken(request) ? await currentUser(env, request, now) : null };
        return await route.handler(ctx);
      }
      return json({ error: 'Not found' }, 404);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, details: err.details }, err.status);
      console.error('unhandled', url.pathname, err instanceof Error ? err.stack : err);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  };

export default {
  fetch: async (request: Request, env: Env): Promise<Response> => secure(await handle(request, env)),

  /** Nightly tidy-up (Cron Trigger). */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await cleanup(env, Math.floor(Date.now() / 1000));
  },
};
