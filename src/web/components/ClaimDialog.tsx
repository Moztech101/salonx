import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, send, sendBytes } from '../api';
import { MAIN, prepare, THUMB } from '../images';
import { useSession } from '../session';

export function ClaimDialog({ businessId, name, open, onClose }: { businessId: string; name: string; open: boolean; onClose: () => void }) {
  const { user, openSignIn } = useSession();
  const ref = useRef<HTMLDialogElement>(null);
  const [relationship, setRelationship] = useState('owner');
  const [phone, setPhone] = useState('');
  const [statement, setStatement] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [state, setState] = useState<'form' | 'sending' | 'done'>('form');
  const [error, setError] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { setState('form'); setError(''); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('sending'); setError('');
    try {
      const evidence: string[] = [];
      for (const file of files) {
        // Evidence is stored privately: only the claimant and moderators can ever open it.
        const [main, thumb] = await Promise.all([prepare(file, MAIN), prepare(file, THUMB)]);
        const res = await sendBytes<{ mediaId: string; uploadToken: string }>('POST', '/api/media?purpose=claim_evidence', main);
        await sendBytes('PUT', `/api/media/${res.mediaId}/thumb`, thumb, { 'x-upload-token': res.uploadToken });
        evidence.push(res.mediaId);
      }
      await send('POST', '/api/claims', { businessId, relationship, contactPhone: phone, statement, evidence });
      setState('done');
    } catch (err) {
      setError(err instanceof ApiError && err.details?.length ? err.details.map((d) => d.message).join(' ') : err instanceof Error ? err.message : 'Something went wrong.');
      setState('form');
    }
  };

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="claim-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-body">
        <h2 id="claim-title">Claim {name}</h2>
        {!user ? (
          <>
            <p>Sign in first, so we can link the business to your account.</p>
            <p><button type="button" className="btn btn-primary" onClick={() => { onClose(); openSignIn(); }}>Sign in</button></p>
          </>
        ) : state === 'done' ? (
          <>
            <p>Thank you. A moderator will contact you on the number you gave to confirm that you run this business. This can take a few days.</p>
            <p><button type="button" className="btn" onClick={onClose}>Close</button></p>
          </>
        ) : (
          <form onSubmit={submit}>
            <label>Your connection to this business
              <select value={relationship} onChange={(e) => setRelationship(e.target.value)}>
                <option value="owner">I own it</option><option value="manager">I manage it</option><option value="representative">I act for the owner</option>
              </select>
            </label>
            <label>Phone number we can call you on
              <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="076 123456" required />
            </label>
            <label>Anything that helps us confirm it (optional)
              <textarea value={statement} onChange={(e) => setStatement(e.target.value)} maxLength={1000} rows={3} placeholder="For example: I started the shop in 2019 and my shop number is 14." />
            </label>
            <label>Photos as proof, up to 3 (optional)
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFiles(Array.from<File>(e.target.files ?? []).slice(0, 3))} />
            </label>
            <p className="small muted">Good proof: you in front of the business, a licence or receipt with its name. These photos stay private. Only moderators see them, and never show them to anyone else.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <p>
              <button type="submit" className="btn btn-primary" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send claim'}</button>{' '}
              <button type="button" className="btn" onClick={onClose}>Cancel</button>
            </p>
          </form>
        )}
      </div>
    </dialog>
  );
}
