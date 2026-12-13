import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError, getReference, send, sendBytes, type Area, type Reference } from '../api';
import { Message } from '../components/Cards';
import { Turnstile } from '../components/Turnstile';
import { useTitle } from '../hooks';
import { assess, MAIN, prepare, THUMB } from '../images';
import type { Issue } from '../quality';
import { Link } from '../nav';
import { useSession } from '../session';

interface Match { source: 'listing' | 'pending'; name?: string; slug?: string; reasons: string[]; possibleBranch?: boolean }
interface Photo { file: File; preview: string; issues: Issue[] }
const MAX_PHOTOS = 4;

const indent: Record<string, string> = { region: '', district: '  ', town: '    ', neighbourhood: '      ' };
function orderedAreas(areas: Area[]): Area[] {
  const out: Area[] = [];
  const walk = (parent: string | null) => areas.filter((a) => a.parent_id === parent).forEach((a) => { out.push(a); walk(a.id); });
  walk(null);
  return out;
}

export function Suggest() {
  useTitle('Suggest a business | SaloneX');
  const { user, openSignIn } = useSession();
  const [ref, setRef] = useState<Reference | null>(null);
  const [f, setF] = useState({ name: '', categoryId: '', areaId: '', landmark: '', phone: '', whatsapp: '', description: '' });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const checked = useRef('');

  useEffect(() => { void getReference().then(setRef).catch(() => setError('The form could not load. Please refresh.')); }, []);
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.preview)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const onToken = useCallback((t: string | null) => setToken(t), []);

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((old) => ({ ...old, [k]: e.target.value }));
  const areas = useMemo(() => (ref ? orderedAreas(ref.areas) : []), [ref]);
  const categories = ref?.categories.filter((c) => c.parent_id === null) ?? [];

  /** Looks for the same business before it is added twice. */
  const checkDuplicates = async () => {
    const key = `${f.name}|${f.phone}|${f.categoryId}|${pin?.lat ?? ''}`;
    if (f.name.trim().length < 2 || key === checked.current) return;
    checked.current = key;
    try {
      const r = await send<{ matches: Match[] }>('POST', '/api/duplicates', {
        name: f.name.trim(), ...(f.categoryId ? { categoryId: f.categoryId } : {}), ...(f.phone ? { phone: f.phone } : {}), ...(pin ?? {}),
      });
      setMatches(r.matches);
    } catch { setMatches([]); }
  };

  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    const added: Photo[] = [];
    for (const file of Array.from(files)) {
      if (photos.length + added.length >= MAX_PHOTOS) break;
      added.push({ file, preview: URL.createObjectURL(file), issues: await assess(file).catch(() => []) });
    }
    // A photo that is far too small is turned away straight away; softer problems are shown as advice.
    const keep = added.filter((p) => !p.issues.some((i) => i.level === 'block'));
    for (const p of added) if (!keep.includes(p)) { URL.revokeObjectURL(p.preview); setProblems((e) => ({ ...e, photos: p.issues.find((i) => i.level === 'block')!.text })); }
    if (keep.length) setProblems((e) => { const { photos: _drop, ...rest } = e; return rest; });
    setPhotos([...photos, ...keep]);
  };
  const dropPhoto = (i: number) => { URL.revokeObjectURL(photos[i]!.preview); setPhotos(photos.filter((_, n) => n !== i)); };

  const locate = () => {
    setError('');
    if (!navigator.geolocation) { setError('This device cannot share its location. Describe a landmark instead.'); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => setPin({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lng: Math.round(p.coords.longitude * 1e5) / 1e5 }),
      () => setError('We could not get your location. Describe a landmark instead.'),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setProblems({});
    if (!user && !token) { setError('Please wait for the verification check to finish.'); return; }
    try {
      const uploaded: { mediaId: string; uploadToken: string }[] = [];
      for (const [i, p] of photos.entries()) {
        setBusy(`Uploading photo ${i + 1} of ${photos.length}…`);
        const [main, thumb] = await Promise.all([prepare(p.file, MAIN), prepare(p.file, THUMB)]);
        const res = await sendBytes<{ mediaId: string; uploadToken: string }>('POST', '/api/media?purpose=listing', main, token ? { 'x-turnstile-token': token } : {});
        await sendBytes('PUT', `/api/media/${res.mediaId}/thumb`, thumb, { 'x-upload-token': res.uploadToken });
        uploaded.push(res);
      }
      setBusy('Sending…');
      const body = {
        kind: 'new_listing', name: f.name.trim(), categoryId: f.categoryId, areaId: f.areaId,
        ...(f.landmark.trim() ? { landmark: f.landmark.trim() } : {}), ...(f.description.trim() ? { description: f.description.trim() } : {}),
        ...(f.phone.trim() ? { phone: f.phone.trim() } : {}), ...(f.whatsapp.trim() ? { whatsapp: f.whatsapp.trim() } : {}),
        ...(pin ?? {}), photos: uploaded, ...(token ? { turnstileToken: token } : {}),
      };
      const r = await send<{ trackingCode: string }>('POST', '/api/submissions', body);
      setCode(r.trackingCode);
    } catch (err) {
      if (err instanceof ApiError && err.details.length) setProblems(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      // A Turnstile token works once, so the person is asked to complete the check again.
      if (!user) { setToken(null); setResetKey((k) => k + 1); }
    } finally { setBusy(''); }
  };

  if (code) {
    return (
      <div className="wrap narrow">
        <Message title="Thank you. Your suggestion is in.">
          <p>A moderator will review it. Keep this code to check progress:</p>
          <p className="code" aria-label={`Tracking code ${code}`}>{code}</p>
          <p><Link to={`/track/${code}`} className="btn btn-primary">Check status</Link> <Link to="/" className="btn">Back to home</Link></p>
        </Message>
      </div>
    );
  }

  const err = (k: string) => problems[k] && <p className="error" id={`e-${k}`}>{problems[k]}</p>;
  return (
    <div className="wrap narrow">
      <h1 className="page-title">Suggest a business</h1>
      <p className="lead">Know a place that is missing? Add it in a minute. A moderator checks every suggestion before it appears.</p>
      {!user && <p className="notice">You can suggest without an account. <button type="button" className="link" onClick={openSignIn}>Sign in</button> to track your suggestions easily.</p>}

      <form className="form" onSubmit={submit} noValidate>
        <label>Business name
          <input value={f.name} onChange={set('name')} onBlur={checkDuplicates} maxLength={120} required aria-describedby="e-name" />
        </label>{err('name')}

        {matches.length > 0 && (
          <div className="message" role="status">
            <h2>Is it already here?</h2>
            <ul>
              {matches.map((m, i) => (
                <li key={i}>
                  {m.slug ? <Link to={`/b/${m.slug}`}>{m.name}</Link> : <span>A suggestion for this is already waiting for review.</span>}
                  {m.possibleBranch && ' (this could be another branch)'}
                </li>
              ))}
            </ul>
            <p className="small">If yours is a different business, carry on.</p>
          </div>
        )}

        <div className="two">
          <label>Category
            <select value={f.categoryId} onChange={set('categoryId')} required>
              <option value="">Choose…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {err('categoryId')}
          </label>
          <label>Area
            <select value={f.areaId} onChange={set('areaId')} required>
              <option value="">Choose…</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{indent[a.kind] ?? ''}{a.name}</option>)}
            </select>
            {err('areaId')}
          </label>
        </div>

        <div className="two">
          <label>Phone
            <input type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} onBlur={checkDuplicates} placeholder="076 123456" autoComplete="off" />
            {err('phone')}
          </label>
          <label>WhatsApp (if different)
            <input type="tel" inputMode="tel" value={f.whatsapp} onChange={set('whatsapp')} autoComplete="off" />
            {err('whatsapp')}
          </label>
        </div>

        <label>Landmark
          <input value={f.landmark} onChange={set('landmark')} maxLength={200} placeholder="Opposite the main market gate" />
          {err('landmark')}
        </label>
        <div className="pin">
          <button type="button" className="btn" onClick={locate}>{pin ? 'Update my location' : 'I am at the place now: use my location'}</button>
          {pin && <span className="small muted"> Pin saved ({pin.lat}, {pin.lng}) <button type="button" className="link" onClick={() => setPin(null)}>Remove</button></span>}
        </div>

        <label>What do they offer? (optional)
          <textarea value={f.description} onChange={set('description')} maxLength={2000} rows={4} />
        </label>

        <fieldset>
          <legend>Photos (optional, up to {MAX_PHOTOS})</legend>
          <p className="small muted">Good photos help people choose you. Take them in daylight, hold the phone sideways, and show the front of the place, the inside, and your best product. A moderator checks every photo, and we remove location data automatically.</p>
          {problems.photos && <p className="error" role="alert">{problems.photos}</p>}
          <div className="previews">
            {photos.map((p, i) => (
              <div key={p.preview} className="preview">
                <img src={p.preview} alt={`Chosen photo ${i + 1}`} />
                {p.issues.map((x) => <p key={x.text} className="small warn">{x.text}</p>)}
                <button type="button" className="link" onClick={() => dropPhoto(i)}>Remove</button>
              </div>
            ))}
          </div>
          {photos.length < MAX_PHOTOS && <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />}
        </fieldset>

        {!user && <Turnstile key={resetKey} onToken={onToken} />}

        <div aria-live="polite">{error && <p className="error">{error}</p>}</div>
        <button type="submit" className="btn btn-primary" disabled={!!busy || !ref}>{busy || 'Send suggestion'}</button>
      </form>
    </div>
  );
}
