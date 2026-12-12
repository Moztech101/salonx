// Keeps the separate search database in step with the main one.
import type { Env } from '../env';
import { toFtsQuery } from '../../shared/text';

export async function indexBusiness(env: Env, businessId: string): Promise<void> {
  const row = await env.DB.prepare(
    `SELECT b.name, b.description, b.listing_status, b.category_id, c.parent_id AS parent_category_id,
            c.name || ' ' || coalesce(pc.name,'') AS categories,
            l.area_id, l.landmark, coalesce(l.address_text,'') AS address_text,
            a.name || ' ' || coalesce(pa.name,'') AS area,
            CASE WHEN a.kind = 'district' THEN a.id WHEN pa.kind = 'district' THEN pa.id ELSE ga.id END AS district_id,
            (SELECT group_concat(i.name, ' ') FROM business_items i WHERE i.business_id = b.id) AS keywords
     FROM businesses b
     JOIN categories c ON c.id = b.category_id LEFT JOIN categories pc ON pc.id = c.parent_id
     LEFT JOIN business_locations l ON l.business_id = b.id AND l.is_primary = 1
     LEFT JOIN areas a ON a.id = l.area_id LEFT JOIN areas pa ON pa.id = a.parent_id LEFT JOIN areas ga ON ga.id = pa.parent_id
     WHERE b.id = ?`,
  ).bind(businessId).first<Record<string, string | null>>();

  const s = env.SEARCH_DB;
  const remove = [
    s.prepare('DELETE FROM listing_search WHERE rowid = (SELECT doc_id FROM search_docs WHERE business_id = ?)').bind(businessId),
  ];
  if (!row || row.listing_status !== 'published') {
    await s.batch([...remove, s.prepare('DELETE FROM search_docs WHERE business_id = ?').bind(businessId)]);
    return;
  }
  await s.batch([
    s.prepare('INSERT OR IGNORE INTO search_docs (business_id) VALUES (?)').bind(businessId),
    ...remove,
    s.prepare(
      `INSERT INTO listing_search (rowid, name, categories, keywords, area, landmark, description,
         category_id, parent_category_id, area_id, district_id)
       SELECT doc_id, ?,?,?,?,?,?,?,?,?,? FROM search_docs WHERE business_id = ?`,
    ).bind(row.name, row.categories, row.keywords ?? '', row.area ?? '', `${row.landmark ?? ''} ${row.address_text ?? ''}`,
      row.description, row.category_id, row.parent_category_id ?? null, row.area_id ?? null, row.district_id ?? null, businessId),
  ]);
}

/** Returns business ids, best first. Tries "all words" and then "any word". */
export async function searchIds(env: Env, q: string, category: string | null, area: string | null, limit = 20): Promise<string[]> {
  for (const mode of ['AND', 'OR'] as const) {
    const match = toFtsQuery(q, mode);
    if (!match) return [];
    const { results } = await env.SEARCH_DB.prepare(
      `SELECT d.business_id AS id FROM listing_search JOIN search_docs d ON d.doc_id = listing_search.rowid
       WHERE listing_search MATCH ?1
         AND (?2 IS NULL OR category_id = ?2 OR parent_category_id = ?2)
         AND (?3 IS NULL OR area_id = ?3 OR district_id = ?3)
       ORDER BY bm25(listing_search, 10.0, 5.0, 4.0, 3.0, 3.0, 1.0) LIMIT ?4`,
    ).bind(match, category, area, limit).all<{ id: string }>();
    if (results.length) return results.map((r) => r.id);
  }
  return [];
}
