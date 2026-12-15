// Moderator screen. Hiding it from other people is only a courtesy: the server checks the role on every action.
import { useEffect, useState } from 'react';
import { get, send, sendBytes, getReference, type Banner, type Reference } from '../api';
import { PhotoManager } from '../components/PhotoManager';
import { prepare } from '../images';
import { mediaUrl } from '../format';
import { Message } from '../components/Cards';
import { useTitle } from '../hooks';
import { Link } from '../nav';
import { useSession } from '../session';
import { timeAgo } from '../format';

interface Submission {
  id: string; kind: 'new_listing' | 'edit_suggestion'; business_id: string | null; business_name: string | null; tracking_code: string;
  payload: string; created_at: number; status: string; review_note: string | null; media: string | null;
}
interface Report {
  id: string; business_id: string; business_name: string; business_slug: string; listing_status: string;
  target_type: string; target_id: string; reason: string; details: string; created_at: number;
}
interface Claim {
  id: string; business_id: string; business_name: string; relationship: string; contact_phone: string; statement: string;
  status: string; created_at: number; display_name: string; email: string | null; evidence: string | null;
}
interface Queue { submissions: Submission[]; claims: Claim[]; reports: Report[] }

const REASON: Record<string, string> = {
  wrong_info: 'Something is wrong', wrong_location: 'Wrong location', duplicate: 'Listed twice', impersonation: 'Impersonation',
  spam: 'Spam', harmful: 'Harmful or offensive', closed: 'Closed down', other: 'Other',
};

function Photos({ ids }: { ids: string[] }) {
  if (!ids.length) return <p className="muted small">No photos.</p>;
  return (
    <div className="previews">
      {ids.map((id) => (
        <a key={id} href={`/media/${id}`} target="_blank" rel="noopener" className="preview">
          <img src={`/media/${id}/thumb`} alt="Photo to review. Open for the full size." />
        </a>
      ))}
    </div>
  );
}

function SubmissionCard({ s, reference, onDone }: { s: Submission; reference: Reference | null; onDone: () => void }) {
  const p = JSON.parse(s.payload) as Record<string, any>;
  const photos: string[] = (s.media ? (JSON.parse(s.media) as (string | null)[]) : []).filter((x): x is string => !!x);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const category = reference?.categories.find((c) => c.id === p.categoryId)?.name ?? p.categoryId;
  const area = reference?.areas.find((a) => a.id === p.areaId)?.name ?? p.areaId;

  const decide = async (decision: 'approved' | 'rejected' | 'needs_info' | 'duplicate') => {
    if ((decision === 'rejected' || decision === 'needs_info') && note.trim().length < 3) { setError('Add a short note so the person knows why.'); return; }
    setBusy(true); setError('');
    try { await send('POST', `/api/admin/submissions/${s.id}`, { decision, note: note.trim() }); onDone(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed'); setBusy(false); }
  };

  return (
    <article className="queue-item">
      <header>
        <h3>{s.kind === 'new_listing' ? (p.name as string) : `Correction for ${s.business_name ?? 'a listing'}`}</h3>
        <p className="muted small">{s.kind === 'new_listing' ? 'New listing' : 'Edit suggestion'} · {s.tracking_code} · {timeAgo(s.created_at, Math.floor(Date.now() / 1000))}{s.status === 'needs_info' ? ' · waiting for more information' : ''}</p>
      </header>
      <dl className="facts">
        {s.kind === 'new_listing' && <><dt>Category</dt><dd>{category}</dd><dt>Area</dt><dd>{area}</dd></>}
        {p.phone && <><dt>Phone</dt><dd>{p.phone}</dd></>}
        {p.whatsapp && <><dt>WhatsApp</dt><dd>{p.whatsapp}</dd></>}
        {p.landmark && <><dt>Landmark</dt><dd>{p.landmark}</dd></>}
        {p.lat !== undefined && <><dt>Map pin</dt><dd><a href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`} target="_blank" rel="noopener">Open ({p.lat}, {p.lng})</a></dd></>}
        {p.description && <><dt>Description</dt><dd className="desc">{p.description}</dd></>}
        {s.business_id && s.kind === 'edit_suggestion' && <><dt>Listing</dt><dd>{s.business_name}</dd></>}
      </dl>
      <Photos ids={photos} />
      <label>Note to the person (required to reject or ask for more)
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide('approved')}>Approve</button>
        <button type="button" className="btn" disabled={busy} onClick={() => decide('needs_info')}>Ask for more</button>
        <button type="button" className="btn" disabled={busy} onClick={() => decide('duplicate')}>Already listed</button>
        <button type="button" className="btn" disabled={busy} onClick={() => decide('rejected')}>Reject</button>
      </div>
    </article>
  );
}

function ClaimCard({ c, onDone }: { c: Claim; onDone: () => void }) {
  const [method, setMethod] = useState('phone_callback');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decide = async (decision: 'approved' | 'rejected' | 'needs_info') => {
    if (decision !== 'approved' && text.trim().length < 3) { setError('Write a short note for the claimant.'); return; }
    setBusy(true); setError('');
    try { await send('POST', `/api/admin/claims/${c.id}`, { decision, note: text.trim(), ...(decision === 'approved' ? { method } : {}) }); onDone(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed'); setBusy(false); }
  };
  const evidence: string[] = JSON.parse(c.evidence ?? '[]');
  return (
    <article className="queue-item">
      <header>
        <h3>{c.business_name}</h3>
        <p className="muted small">{c.display_name}{c.email ? ` (${c.email})` : ''} says: {c.relationship} · call <strong>{c.contact_phone}</strong> · {timeAgo(c.created_at, Math.floor(Date.now() / 1000))}</p>
      </header>
      {c.statement && <p className="desc">{c.statement}</p>}
      <Photos ids={evidence} />
      <p className="small muted">Phone the number above and ask something only the owner would know. Record how you checked.</p>
      <label>How did you verify?
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="phone_callback">Phone call back</option><option value="site_visit">Site visit</option>
          <option value="document">Document</option><option value="other">Other</option>
        </select>
      </label>
      <label>Note (required to reject or ask for more)<input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide('approved')}>Approve</button>
        <button type="button" className="btn" disabled={busy} onClick={() => decide('needs_info')}>Ask for more</button>
        <button type="button" className="btn" disabled={busy} onClick={() => decide('rejected')}>Reject</button>
      </div>
    </article>
  );
}

function ReportCard({ r, onDone }: { r: Report; onDone: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (job: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await job(); onDone(); } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); setBusy(false); }
  };
  const need = () => { if (text.trim().length < 3) { setError('Write a short note about what you did.'); return false; } return true; };
  const close = (status: 'resolved' | 'dismissed') => { if (need()) void run(() => send('POST', `/api/admin/reports/${r.id}`, { status, resolution: text.trim() })); };
  const hideTarget = () => { if (need()) void run(async () => {
    await send('POST', `/api/admin/content/${r.target_type}/${r.target_id}`, { action: 'hide', reason: text.trim() });
    await send('POST', `/api/admin/reports/${r.id}`, { status: 'resolved', resolution: `Hidden: ${text.trim()}` });
  }); };
  const hideListing = () => { if (need()) void run(async () => {
    await send('POST', `/api/admin/businesses/${r.business_id}/status`, { listingStatus: 'hidden', reason: text.trim() });
    await send('POST', `/api/admin/reports/${r.id}`, { status: 'resolved', resolution: `Listing hidden: ${text.trim()}` });
  }); };

  return (
    <article className="queue-item">
      <header>
        <h3>{REASON[r.reason] ?? r.reason}: {r.business_name}</h3>
        <p className="muted small">About {r.target_type} · {timeAgo(r.created_at, Math.floor(Date.now() / 1000))} · <Link to={`/b/${r.business_slug}`}>View listing</Link></p>
      </header>
      {r.details && <p className="desc">{r.details}</p>}
      <label>What did you decide or do?
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => close('resolved')}>Resolved</button>
        <button type="button" className="btn" disabled={busy} onClick={() => close('dismissed')}>Dismiss</button>
        {(r.target_type === 'media' || r.target_type === 'update') && <button type="button" className="btn" disabled={busy} onClick={hideTarget}>Hide this {r.target_type === 'media' ? 'photo' : 'post'}</button>}
        <button type="button" className="btn" disabled={busy} onClick={hideListing}>Hide the listing</button>
      </div>
    </article>
  );
}

function BannerRow({ b, first, last, onDone }: { b: Banner; first: boolean; last: boolean; onDone: () => void }) {
  const [headline, setHeadline] = useState(b.headline); const [subline, setSubline] = useState(b.subline);
  const [link, setLink] = useState(b.link ?? ''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const act = async (body: unknown) => {
    setBusy(true); setError('');
    try { await send('PATCH', `/api/admin/banners/${b.id}`, body); onDone(); } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); } finally { setBusy(false); }
  };
  return (
    <article className="queue-item banner-row">
      <img src={b.mediaId ? mediaUrl(b.mediaId, true) : b.imageUrl ?? ''} alt="" className="banner-thumb" />
      <div className="banner-fields">
        <label>Headline<input value={headline} maxLength={80} onChange={(e) => setHeadline(e.target.value)} /></label>
        <label>Short line<input value={subline} maxLength={160} onChange={(e) => setSubline(e.target.value)} /></label>
        <label>Link (optional, for example /search?category=food-dining)<input value={link} maxLength={300} onChange={(e) => setLink(e.target.value)} /></label>
        {b.credit && <p className="muted small">Credit shown: {b.credit}</p>}
        {error && <p role="alert" className="error">{error}</p>}
        <p className="actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act({ headline, subline, link: link.trim() || null })}>Save text</button>
          <button type="button" className="btn" disabled={busy || first} onClick={() => act({ move: 'up' })}>Move up</button>
          <button type="button" className="btn" disabled={busy || last} onClick={() => act({ move: 'down' })}>Move down</button>
          <button type="button" className="btn" disabled={busy} onClick={() => act({ isActive: !b.isActive })}>{b.isActive ? 'Hide' : 'Show'}</button>
          <button type="button" className="btn" disabled={busy} onClick={async () => { if (confirm('Remove this banner?')) { setBusy(true); try { await send('DELETE', `/api/admin/banners/${b.id}`); onDone(); } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); setBusy(false); } } }}>Remove</button>
        </p>
      </div>
    </article>
  );
}

function ListingPhotos() {
  const [q, setQ] = useState(''); const [hits, setHits] = useState<{ id: string; name: string; area: string | null }[]>([]);
  const [pick, setPick] = useState<{ id: string; name: string } | null>(null); const [error, setError] = useState('');
  const find = async (e: React.FormEvent) => {
    e.preventDefault(); setError('');
    try { setHits((await get<{ items: { id: string; name: string; area: string | null }[] }>(`/api/search?q=${encodeURIComponent(q)}`)).items); }
    catch (err) { setError(err instanceof Error ? err.message : 'Search failed'); }
  };
  return (
    <section>
      <p className="muted">Find a listing, then add, reorder or remove its photos and choose the cover. Changes show straight away.</p>
      <form onSubmit={find} className="actions"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by business name" aria-label="Search by business name" /><button className="btn btn-primary" type="submit" disabled={q.trim().length < 2}>Find</button></form>
      {error && <p role="alert" className="error">{error}</p>}
      {!pick && hits.map((h) => <p key={h.id}><button type="button" className="btn" onClick={() => setPick({ id: h.id, name: h.name })}>{h.name}{h.area ? ` · ${h.area}` : ''}</button></p>)}
      {pick && (<article className="queue-item"><h3>{pick.name} <button type="button" className="btn" onClick={() => setPick(null)}>Choose another</button></h3><PhotoManager businessId={pick.id} /></article>)}
    </section>
  );
}

function Banners() {
  const [rows, setRows] = useState<Banner[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [headline, setHeadline] = useState(''); const [subline, setSubline] = useState(''); const [link, setLink] = useState('');
  const [wiki, setWiki] = useState(''); const [credit, setCredit] = useState(''); const [creditUrl, setCreditUrl] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const load = () => get<{ banners: Banner[] }>('/api/admin/banners').then((r) => setRows(r.banners)).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  const add = async () => {
    setBusy(true); setError('');
    try {
      let mediaId: string | null = null;
      if (file) {
        const [main, thumb] = await Promise.all([prepare(file, { edge: 1600, bytes: 450_000 }), prepare(file, { edge: 480, bytes: 60_000 })]);
        const res = await sendBytes<{ mediaId: string; uploadToken: string }>('POST', '/api/media?purpose=update', main);
        await sendBytes('PUT', `/api/media/${res.mediaId}/thumb`, thumb, { 'x-upload-token': res.uploadToken });
        mediaId = res.mediaId;
      }
      await send('POST', '/api/admin/banners', {
        mediaId, imageUrl: mediaId ? null : wiki.trim() || null, headline, subline, link: link.trim() || null,
        credit: mediaId ? '' : credit, creditUrl: mediaId ? null : creditUrl.trim() || null,
      });
      setFile(null); setHeadline(''); setSubline(''); setLink(''); setWiki(''); setCredit(''); setCreditUrl(''); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); } finally { setBusy(false); }
  };
  return (
    <section>
      <p className="muted">These pictures slide across the top of the home page. Change them any time, with no code and no deploy. Without banners the home page shows its default collage.</p>
      {rows?.map((b, k) => <BannerRow key={b.id + (b.isActive ?? '')} b={b} first={k === 0} last={k === rows.length - 1} onDone={load} />)}
      <article className="queue-item">
        <h3>Add a banner</h3>
        <label>Photo from your device (landscape works best)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <p className="muted small">Or, for a Wikimedia Commons picture, paste its upload.wikimedia.org address and the credit that its licence needs.</p>
        <label>Wikimedia picture address<input value={wiki} disabled={!!file} onChange={(e) => setWiki(e.target.value)} placeholder="https://upload.wikimedia.org/…" /></label>
        <label>Credit line<input value={credit} disabled={!!file} maxLength={200} onChange={(e) => setCredit(e.target.value)} placeholder="Photo: Name, CC BY-SA 4.0" /></label>
        <label>Credit link<input value={creditUrl} disabled={!!file} onChange={(e) => setCreditUrl(e.target.value)} placeholder="https://commons.wikimedia.org/wiki/File:…" /></label>
        <label>Headline<input value={headline} maxLength={80} onChange={(e) => setHeadline(e.target.value)} /></label>
        <label>Short line<input value={subline} maxLength={160} onChange={(e) => setSubline(e.target.value)} /></label>
        <label>Link (optional)<input value={link} maxLength={300} onChange={(e) => setLink(e.target.value)} placeholder="/search?category=places-getaways" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <p className="actions"><button type="button" className="btn btn-primary" disabled={busy || (!file && !wiki.trim())} onClick={add}>{busy ? 'Adding…' : 'Add banner'}</button></p>
      </article>
    </section>
  );
}

export function Admin() {
  useTitle('Moderation | SaloneX');
  const { user, ready, openSignIn } = useSession();
  const [queue, setQueue] = useState<Queue | null>(null);
  const [ref, setRef] = useState<Reference | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'submissions' | 'claims' | 'reports' | 'banners' | 'photos'>('submissions');
  const staff = !!user && user.role !== 'user';

  const load = () => get<Queue>('/api/admin/queue').then(setQueue).catch((e: Error) => setError(e.message));
  useEffect(() => { if (staff) { void load(); void getReference().then(setRef).catch(() => undefined); } }, [staff]);

  if (!ready) return <div className="wrap"><p className="muted pad">Loading…</p></div>;
  if (!user) return <div className="wrap narrow"><Message title="Moderators sign in here"><p><button type="button" className="btn btn-primary" onClick={openSignIn}>Sign in</button></p></Message></div>;
  if (!staff) return <div className="wrap narrow"><Message title="Moderators only"><p>This page is for SaloneX moderators.</p><p><Link to="/" className="btn">Back to home</Link></p></Message></div>;

  return (
    <div className="wrap">
      <h1 className="page-title">Moderation</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'submissions'} onClick={() => setTab('submissions')}>Suggestions{queue ? ` (${queue.submissions.length})` : ''}</button>
        <button role="tab" aria-selected={tab === 'claims'} onClick={() => setTab('claims')}>Claims{queue ? ` (${queue.claims.length})` : ''}</button>
        <button role="tab" aria-selected={tab === 'reports'} onClick={() => setTab('reports')}>Reports{queue ? ` (${queue.reports.length})` : ''}</button>
        <button role="tab" aria-selected={tab === 'banners'} onClick={() => setTab('banners')}>Home banners</button>
        <button role="tab" aria-selected={tab === 'photos'} onClick={() => setTab('photos')}>Listing photos</button>
      </div>
      {error && <Message title="Could not load the queue">{error}</Message>}
      {queue && tab === 'submissions' && (queue.submissions.length
        ? queue.submissions.map((s) => <SubmissionCard key={s.id} s={s} reference={ref} onDone={load} />)
        : <Message title="Nothing waiting">All suggestions have been reviewed.</Message>)}
      {queue && tab === 'claims' && (queue.claims.length
        ? queue.claims.map((c) => <ClaimCard key={c.id} c={c} onDone={load} />)
        : <Message title="No claims waiting" />)}
      {tab === 'banners' && <Banners />}
      {tab === 'photos' && <ListingPhotos />}
      {queue && tab === 'reports' && (queue.reports.length
        ? queue.reports.map((r) => <ReportCard key={r.id} r={r} onDone={load} />)
        : <Message title="No open reports" />)}
    </div>
  );
}
