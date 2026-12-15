import { useCallback, useEffect, useState } from 'react';
import { get, send, sendBytes, ApiError } from '../api';
import { mediaUrl } from '../format';
import { assess, MAIN, prepare, THUMB } from '../images';

interface Row { id: string; isCover: number; state: string }

/** Add, reorder, choose the cover of, and remove a listing's photos. Used by owners and by moderators. */
export function PhotoManager({ businessId }: { businessId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tips, setTips] = useState('');
  const base = `/api/manage/businesses/${businessId}/photos`;
  const load = useCallback(() => get<{ photos: Row[] }>(base).then((r) => setRows(r.photos)).catch((e: Error) => setError(e.message)), [base]);
  useEffect(() => { setRows(null); setError(''); void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); } catch (e) { setError(e instanceof ApiError && e.details?.length ? e.details.map((d) => d.message).join(' ') : e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  };
  const add = (file: File) => run(async () => {
    setTips('');
    const issues = await assess(file).catch(() => []);
    const blocked = issues.find((i) => i.level === 'block');
    if (blocked) throw new Error(blocked.text);
    const advice = issues.map((i) => i.text).join(' '); if (advice) setTips(advice);
    const [main, thumb] = await Promise.all([prepare(file, MAIN), prepare(file, THUMB)]);
    const res = await sendBytes<{ mediaId: string; uploadToken: string }>('POST', '/api/media?purpose=listing', main);
    await sendBytes('PUT', `/api/media/${res.mediaId}/thumb`, thumb, { 'x-upload-token': res.uploadToken });
    await send('POST', base, { mediaId: res.mediaId });
  });
  const move = (i: number, d: -1 | 1) => {
    if (!rows) return; const j = i + d; if (j < 0 || j >= rows.length) return;
    const next = rows.slice(); [next[i], next[j]] = [next[j]!, next[i]!];
    return run(() => send('PUT', `${base}/order`, { order: next.map((r) => r.id) }));
  };

  return (
    <section className="photo-manager">
      <h3>Photos</h3>
      <p className="small muted">The cover is the picture on cards and at the top of the listing. Use bright daylight and hold the phone sideways.</p>
      {rows && rows.length === 0 && <p className="muted">No photos yet. The listing shows an illustration until one is added.</p>}
      <ul className="pm-grid">
        {rows?.map((r, i) => (
          <li key={r.id} className={r.isCover ? 'cover' : ''}>
            <img src={mediaUrl(r.id, true)} alt={r.isCover ? 'Cover photo' : `Photo ${i + 1}`} loading="lazy" />
            {r.isCover ? <span className="pm-badge">Cover</span> : null}
            <div className="pm-actions">
              {!r.isCover && <button type="button" className="btn" disabled={busy} onClick={() => run(() => send('POST', `${base}/${r.id}/cover`))}>Make cover</button>}
              <button type="button" className="btn" disabled={busy || i === 0} aria-label="Move earlier" onClick={() => move(i, -1)}>←</button>
              <button type="button" className="btn" disabled={busy || i === rows.length - 1} aria-label="Move later" onClick={() => move(i, 1)}>→</button>
              <button type="button" className="btn" disabled={busy} onClick={() => { if (confirm('Remove this photo from the listing?')) void run(() => send('DELETE', `${base}/${r.id}`)); }}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
      <label>Add a photo
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void add(f); }} />
      </label>
      {tips && <p className="small muted">Tip: {tips}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
