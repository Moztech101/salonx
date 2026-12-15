// Everything the screens ask the server for, with the shapes the server answers with.
export interface Card {
  id: string; slug: string; name: string; category_id: string; verification_status: string;
  updated_at: number; area: string | null; landmark: string | null; cover_media_id: string | null;
}
export interface UpdatePost { id: string; body: string; media_id: string | null; published_at: number; business_name: string; slug: string }
export interface Category { id: string; parent_id: string | null; name: string }
export interface Area { id: string; parent_id: string | null; kind: string; name: string }
export interface Banner {
  id: string; mediaId: string | null; imageUrl: string | null; headline: string; subline: string; link: string | null;
  credit: string; creditUrl: string | null; sortOrder?: number; isActive?: number;
}
export interface HomeData { categories: { id: string; name: string }[]; recent: Card[]; updates: UpdatePost[]; banners: Banner[] }
export interface Reference { categories: Category[]; areas: Area[] }
export interface Location {
  id: string; branch_label: string | null; is_primary: number; area: string; address_text: string | null;
  landmark: string | null; lat: number | null; lng: number | null; directionsUrl: string | null;
}
export interface Contact { kind: string; value: string; href: string | null }
export interface Item { kind: string; name: string; description: string | null; price_minor: number | null; currency: string; is_available: number }
export interface Listing {
  id: string; slug: string; name: string; description: string; category_id: string; category: string;
  verification_status: string; updated_at: number; attributes: Record<string, unknown>;
  open: { state: 'unknown' | 'open' | 'closed' | 'by_appointment'; source: string };
  locations: Location[]; contacts: Contact[];
  hours: { location_id: string; day_of_week: number; opens_min: number; closes_min: number }[];
  photos: string[]; items: Item[]; updates: UpdatePost[];
}
export interface Page { items: Card[]; nextCursor?: string | null }

export interface FieldProblem { field: string; message: string }
export class ApiError extends Error {
  constructor(public status: number, message: string, public details: FieldProblem[] = []) { super(message); }
}

export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { signal, headers: { accept: 'application/json' } });
  if (!res.ok) {
    throw await asError(res);
  }
  return (await res.json()) as T;
}

async function asError(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; details?: FieldProblem[] };
  return new ApiError(res.status, body.error ?? 'Something went wrong. Please try again.', Array.isArray(body.details) ? body.details : []);
}

/** POST, PUT, PATCH or DELETE with a JSON body. The browser adds the Origin header the server checks. */
export async function send<T = unknown>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method, credentials: 'same-origin',
      headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new ApiError(0, 'You seem to be offline. Please try again.'); }
  if (!res.ok) throw await asError(res);
  return (await res.json().catch(() => ({}))) as T;
}

/** Sends raw bytes (a photo) and returns the JSON answer. */
export async function sendBytes<T = unknown>(method: 'POST' | 'PUT', path: string, bytes: Blob, headers: Record<string, string> = {}): Promise<T> {
  let res: Response;
  try { res = await fetch(path, { method, credentials: 'same-origin', headers: { 'content-type': bytes.type, ...headers }, body: bytes }); }
  catch { throw new ApiError(0, 'You seem to be offline. Please try again.'); }
  if (!res.ok) throw await asError(res);
  return (await res.json()) as T;
}

export interface SessionUser { id: string; display_name: string; email: string | null; role: 'user' | 'moderator' | 'admin' }
export interface PublicConfig {
  firebase: { apiKey: string; authDomain: string; projectId: string } | null;
  turnstileSiteKey: string | null; satelliteKey: string | null;
}
let config: Promise<PublicConfig> | null = null;
export function getConfig(): Promise<PublicConfig> {
  config ??= get<PublicConfig>('/api/config').catch((e) => { config = null; throw e; });
  return config;
}

let reference: Promise<Reference> | null = null;
/** Categories and areas change rarely, so they are fetched once per visit. */
export function getReference(): Promise<Reference> {
  reference ??= get<Reference>('/api/reference').catch((e) => { reference = null; throw e; });
  return reference;
}

/** Counts a view, call, WhatsApp tap or directions request. Failure is ignored on purpose. */
export function track(businessId: string, type: 'view' | 'call' | 'whatsapp' | 'directions'): void {
  void fetch('/api/events', {
    method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ businessId, type }),
  }).catch(() => undefined);
}
