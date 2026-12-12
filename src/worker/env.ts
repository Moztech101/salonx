// Minimal shapes of the Cloudflare bindings this code uses.
// After "npm install", you can replace these with types from "npx wrangler types".
export interface D1Result<T = Record<string, unknown>> { results: T[]; meta: { changes: number } }
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1 { prepare(sql: string): D1Statement; batch(statements: D1Statement[]): Promise<D1Result[]> }
export interface R2Like {
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream | Uint8Array } | null>;
  delete(key: string): Promise<void>;
}
export interface KVLike {
  put(key: string, value: Uint8Array): Promise<void>;
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
  delete(key: string): Promise<void>;
}
export interface Env {
  DB: D1;
  SEARCH_DB: D1;
  MEDIA?: R2Like;      // preferred
  MEDIA_KV?: KVLike;   // fallback if R2 cannot be enabled
  ASSETS?: { fetch(request: Request): Promise<Response> };
  FIREBASE_PROJECT_ID: string;
  // Public browser settings. These are designed to be public; each key is locked to our domain in its own dashboard.
  FIREBASE_API_KEY?: string;
  FIREBASE_AUTH_DOMAIN?: string;
  TURNSTILE_SITE_KEY?: string;
  SATELLITE_API_KEY?: string;
  TURNSTILE_SECRET: string;
  RATE_SALT: string;
}
export interface User {
  id: string; display_name: string; email: string | null; role: 'user' | 'moderator' | 'admin';
  personalisation_enabled: number;
}
