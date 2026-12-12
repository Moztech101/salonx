import { useState, type FormEvent } from 'react';
import { ApiError, get } from '../api';
import { Message } from '../components/Cards';
import { useApi, useTitle } from '../hooks';
import { Link, navigate } from '../nav';

interface Status { status: string; review_note: string | null; created_at: number; decided_at: number | null; slug: string | null }
const LABEL: Record<string, [string, string]> = {
  pending: ['Waiting for review', 'A moderator has not looked at it yet. This usually takes a day or two.'],
  needs_info: ['We need a little more information', 'A moderator left a note below.'],
  approved: ['Approved', 'Thank you. It is now on SaloneX.'],
  rejected: ['Not accepted', 'A moderator decided not to add this one. The note below explains why.'],
  duplicate: ['Already listed', 'This business is already on SaloneX, so we merged your suggestion into it.'],
  withdrawn: ['Withdrawn', 'This suggestion was withdrawn.'],
};

export function Track({ code }: { code: string | null }) {
  useTitle('Check a suggestion | SaloneX');
  const [text, setText] = useState(code ?? '');
  const { data, error, loading } = useApi<Status>(code ? `/api/submissions/${encodeURIComponent(code)}` : null);
  const go = (e: FormEvent) => { e.preventDefault(); const c = text.trim().toUpperCase(); if (c) navigate(`/track/${encodeURIComponent(c)}`); };
  const [title, help] = data ? (LABEL[data.status] ?? [data.status, '']) : ['', ''];
  return (
    <div className="wrap narrow">
      <h1 className="page-title">Check a suggestion</h1>
      <form className="search" onSubmit={go}>
        <label className="sr-only" htmlFor="code">Tracking code</label>
        <input id="code" value={text} onChange={(e) => setText(e.target.value)} placeholder="Your tracking code" autoComplete="off" maxLength={20} />
        <button type="submit">Check</button>
      </form>
      {loading && <p className="muted">Looking…</p>}
      {error && <Message title={error instanceof ApiError && error.status === 404 ? 'No suggestion has that code' : 'We could not check that'}>
        <p>Check the code and try again.</p></Message>}
      {data && (
        <Message title={title}>
          <p>{help}</p>
          {data.review_note && <p className="note">“{data.review_note}”</p>}
          {data.slug && <p><Link to={`/b/${data.slug}`} className="btn btn-primary">View the listing</Link></p>}
        </Message>
      )}
    </div>
  );
}
