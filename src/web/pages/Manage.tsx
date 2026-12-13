import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, get, send, sendBytes, type Listing } from '../api';
import { Message } from '../components/Cards';
import { useTitle } from '../hooks';
import { DAY_NAMES, minutesToTime } from '../format';
import { MAIN, prepare, THUMB } from '../images';
import { Link } from '../nav';
import { useSession } from '../session';

interface Mine { id: string; slug: string; name: string; presence_status: string; followers: number; views_30d: number; actions_30d: number }
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };
const problem = (e: unknown) => e instanceof ApiError && e.details?.length ? e.details.map((d) => d.message).join(' ') : e instanceof Error ? e.message : 'Something went wrong.';

async function uploadPhoto(file: File, purpose: 'listing' | 'update'): Promise<string> {
  const [main, thumb] = await Promise.all([prepare(file, MAIN), prepare(file, THUMB)]);
  const res = await sendBytes<{ mediaId: string; uploadToken: string }>('POST', `/api/media?purpose=${purpose}`, main);
  await sendBytes('PUT', `/api/media/${res.mediaId}/thumb`, thumb, { 'x-upload-token': res.uploadToken });
  return res.mediaId;
}

function Editor({ biz, onChanged }: { biz: Mine; onChanged: () => void }) {
  const [data, setData] = useState<Listing | null>(null);
  const [f, setF] = useState({ description: '', landmark: '', phone: '', whatsapp: '' });
  const [hours, setHours] = useState<Record<number, { open: boolean; from: string; to: string }>>({});
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [post, setPost] = useState('');
  const [postFile, setPostFile] = useState<File | null>(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(() => get<Listing>(`/api/businesses/${biz.slug}`).then((d) => {
    setData(d);
    const phone = d.contacts.find((c) => c.kind === 'phone')?.value ?? '', whatsapp = d.contacts.find((c) => c.kind === 'whatsapp')?.value ?? '';
    setF({ description: d.description, landmark: d.locations[0]?.landmark ?? '', phone, whatsapp });
    const h: Record<number, { open: boolean; from: string; to: string }> = {};
    for (const day of ORDER) {
      const row = d.hours.filter((x) => x.day_of_week === day).sort((a, b) => a.opens_min - b.opens_min)[0];
      h[day] = row ? { open: true, from: minutesToTime(row.opens_min), to: minutesToTime(row.closes_min) } : { open: false, from: '09:00', to: '17:00' };
    }
    setHours(h);
  }).catch((e: Error) => setError(e.message)), [biz.slug]);
  useEffect(() => { void load(); }, [load]);

  const run = async (label: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(label); setError(''); setNote('');
    try { await fn(); setNote(done); await load(); onChanged(); } catch (e) { setError(problem(e)); } finally { setBusy(''); }
  };

  const save = (e: FormEvent) => { e.preventDefault(); void run('save', () => send('PATCH', `/api/manage/businesses/${biz.id}`, {
    description: f.description, landmark: f.landmark || undefined, phone: f.phone || undefined, whatsapp: f.whatsapp || undefined,
    hours: ORDER.filter((d) => hours[d]?.open).map((d) => ({ day: d, opens: toMin(hours[d]!.from), closes: toMin(hours[d]!.to) })),
  }), 'Saved. Your listing is updated.'); };

  if (!data) return <p className="muted pad">{error || 'Loading…'}</p>;
  return (
    <div className="editor">
      <section>
        <h3>Are you open right now?</h3>
        <div className="actions">
          {([['open', 'Open'], ['closed', 'Closed'], ['by_appointment', 'By appointment'], ['unknown', 'Not sure']] as const).map(([v, l]) => (
            <button key={v} type="button" className={`btn${biz.presence_status === v ? ' btn-primary' : ''}`} disabled={!!busy}
              onClick={() => run('presence', () => send('PUT', `/api/manage/businesses/${biz.id}/presence`, { status: v }), `Now showing: ${l}.`)}>{l}</button>
          ))}
        </div>
      </section>

      <form onSubmit={save}>
        <h3>Details</h3>
        <label>About your business<textarea rows={4} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <label>Landmark or directions<input maxLength={200} value={f.landmark} onChange={(e) => setF({ ...f, landmark: e.target.value })} /></label>
        <div className="row2">
          <label>Phone<input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label>WhatsApp<input type="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></label>
        </div>
        <fieldset>
          <legend>Opening hours</legend>
          {ORDER.map((d) => (
            <div className="hours-row" key={d}>
              <label className="check"><input type="checkbox" checked={!!hours[d]?.open} onChange={(e) => setHours({ ...hours, [d]: { ...hours[d]!, open: e.target.checked } })} /> {DAY_NAMES[d]}</label>
              {hours[d]?.open ? <>
                <input type="time" aria-label={`${DAY_NAMES[d]} opens`} value={hours[d]!.from} onChange={(e) => setHours({ ...hours, [d]: { ...hours[d]!, from: e.target.value } })} />
                <span>to</span>
                <input type="time" aria-label={`${DAY_NAMES[d]} closes`} value={hours[d]!.to} onChange={(e) => setHours({ ...hours, [d]: { ...hours[d]!, to: e.target.value } })} />
              </> : <span className="muted small">Closed</span>}
            </div>
          ))}
        </fieldset>
        <p className="small muted">To change the name or category, ask a moderator through the Report link on your listing.</p>
        <p><button type="submit" className="btn btn-primary" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save changes'}</button></p>
      </form>

      <section>
        <h3>Post news</h3>
        <p className="small muted">Short updates show on your listing and to people who follow you.</p>
        <label><span className="sr-only">News</span><textarea rows={3} maxLength={280} value={post} onChange={(e) => setPost(e.target.value)} placeholder="Fresh bread from 7am, or we are closed on Monday" /></label>
        <label>Photo (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPostFile(e.target.files?.[0] ?? null)} /></label>
        <p><button type="button" className="btn" disabled={!!busy || !post.trim()} onClick={() => run('post', async () => {
          const mediaId = postFile ? await uploadPhoto(postFile, 'update') : undefined;
          await send('POST', `/api/manage/businesses/${biz.id}/updates`, { body: post.trim(), ...(mediaId ? { mediaId } : {}) });
          setPost(''); setPostFile(null);
        }, 'Posted.')}>{busy === 'post' ? 'Posting…' : 'Post'}</button></p>
      </section>

      <section>
        <h3>Add a photo</h3>
        <p className="small muted">Bright daylight, held sideways, shows your best work. Photos from verified owners appear straight away.</p>
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={(e) => {
          const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
          void run('photo', async () => { const id = await uploadPhoto(file, 'listing'); await send('POST', `/api/manage/businesses/${biz.id}/photos`, { mediaId: id }); }, 'Photo added.');
        }} />
      </section>

      <div aria-live="polite">{error && <p className="error" role="alert">{error}</p>}{note && <p className="ok">{note}</p>}</div>
    </div>
  );
}

export function Manage() {
  useTitle('My business | SaloneX');
  const { user, ready, openSignIn } = useSession();
  const [list, setList] = useState<Mine[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => get<{ businesses: Mine[] }>('/api/manage/businesses').then((r) => { setList(r.businesses); setOpen((o) => o ?? r.businesses[0]?.id ?? null); }).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { if (user) void load(); }, [user, load]);

  if (!ready) return <div className="wrap"><p className="muted pad">Loading…</p></div>;
  if (!user) return <div className="wrap narrow"><Message title="Sign in to manage your business"><p><button type="button" className="btn btn-primary" onClick={openSignIn}>Sign in</button></p></Message></div>;
  return (
    <div className="wrap">
      <h1 className="page-title">My business</h1>
      {error && <Message title="Could not load your businesses">{error}</Message>}
      {list && !list.length && <Message title="You do not manage a business yet">
        <p>Find your business in search, open it, and choose <strong>Claim it</strong> at the bottom of the page. A moderator confirms it is yours, then it appears here.</p>
        <p><Link to="/search" className="btn">Find my business</Link></p></Message>}
      {list?.map((b) => (
        <article key={b.id} className="queue-item">
          <header>
            <h2><Link to={`/b/${b.slug}`}>{b.name}</Link></h2>
            <p className="muted small">Last 30 days: <strong>{b.views_30d}</strong> views · <strong>{b.actions_30d}</strong> calls, WhatsApp or directions · <strong>{b.followers}</strong> followers</p>
          </header>
          <button type="button" className="btn" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)}>{open === b.id ? 'Close editor' : 'Edit this business'}</button>
          {open === b.id && <Editor biz={b} onChanged={load} />}
        </article>
      ))}
    </div>
  );
}
