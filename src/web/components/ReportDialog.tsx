import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { send } from '../api';
import { useSession } from '../session';
import { Turnstile } from './Turnstile';

const REASONS: [string, string][] = [
  ['wrong_info', 'Something here is wrong'], ['wrong_location', 'The location is wrong'], ['closed', 'It has closed down'],
  ['duplicate', 'It is listed twice'], ['impersonation', 'It pretends to be someone else'], ['spam', 'Spam or advertising'],
  ['harmful', 'Harmful or offensive'], ['other', 'Something else'],
];

export function ReportDialog({ businessId, open, onClose }: { businessId: string; open: boolean; onClose: () => void }) {
  const { user } = useSession();
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('wrong_info');
  const [details, setDetails] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<'form' | 'sending' | 'done'>('form');
  const [error, setError] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const onToken = useCallback((t: string | null) => setToken(t), []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { setState('form'); setError(''); d.showModal(); }
    if (!open && d.open) d.close();
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user && !token) { setError('Please wait for the verification check to finish.'); return; }
    setState('sending'); setError('');
    try {
      await send('POST', '/api/reports', { businessId, reason, details, ...(token ? { turnstileToken: token } : {}) });
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setState('form');
      if (!user) { setToken(null); setResetKey((k) => k + 1); }
    }
  };

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="report-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-body">
        <h2 id="report-title">Report a problem</h2>
        {state === 'done' ? (
          <>
            <p>Thank you. A moderator will look into it.</p>
            <p><button type="button" className="btn" onClick={onClose}>Close</button></p>
          </>
        ) : (
          <form onSubmit={submit}>
            <label>What is the problem?
              <select value={reason} onChange={(e) => setReason(e.target.value)}>
                {REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label>Details (optional)
              <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} rows={4} />
            </label>
            {!user && open && <Turnstile key={resetKey} onToken={onToken} />}
            <div aria-live="polite">{error && <p className="error">{error}</p>}</div>
            <p>
              <button type="submit" className="btn btn-primary" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send report'}</button>{' '}
              <button type="button" className="btn" onClick={onClose}>Cancel</button>
            </p>
          </form>
        )}
      </div>
    </dialog>
  );
}
