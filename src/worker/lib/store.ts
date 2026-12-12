// One small interface, two back ends, so changing storage does not change the rest of the app.
import type { Env } from '../env';
import { HttpError } from './http';

export interface MediaStore {
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<BodyInit | null>;
  delete(key: string): Promise<void>;
}
export function mediaStore(env: Env): MediaStore {
  const r2 = env.MEDIA, kv = env.MEDIA_KV;
  if (r2) return {
    put: async (k, v, mime) => { await r2.put(k, v, { httpMetadata: { contentType: mime } }); },
    get: async (k) => ((await r2.get(k))?.body as BodyInit | undefined) ?? null,
    delete: (k) => r2.delete(k),
  };
  if (kv) return { put: (k, v) => kv.put(k, v), get: (k) => kv.get(k, 'arrayBuffer'), delete: (k) => kv.delete(k) };
  throw new HttpError(503, 'Photo storage is not set up');
}
