// Words that say little about WHICH business this is. Ignored when comparing names.
const GENERIC = new Set(['the', 'and', 'ltd', 'limited', 'sl', 'enterprise', 'enterprises', 'shop', 'store']);

export function normalizeName(input: string): string {
  const words = input
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim().split(' ').filter(Boolean);
  const useful = words.filter((w) => !GENERIC.has(w));
  return (useful.length ? useful : words).join(' ');
}

export function slugify(input: string): string {
  const s = input.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return s || 'listing';
}

function trigrams(s: string): Set<string> {
  const padded = `  ${s} `;
  const out = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** 0 = nothing in common, 1 = same three-letter pieces. Tolerates small spelling mistakes. */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const x = trigrams(a), y = trigrams(b);
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  return (2 * shared) / (x.size + y.size);
}

/** Turns what a person typed into a safe full-text query. Quoting stops query-syntax injection. */
export function toFtsQuery(input: string, join: 'AND' | 'OR' = 'AND'): string | null {
  const tokens = (input.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
  if (!tokens.length) return null;
  return tokens.map((t) => `"${t}"*`).join(` ${join} `);
}
