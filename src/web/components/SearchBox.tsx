import { useEffect, useState, type FormEvent } from 'react';
import { navigate } from '../nav';
import { searchPath } from '../router';

export function SearchBox({ compact = false, initial = '' }: { compact?: boolean; initial?: string }) {
  const [text, setText] = useState(initial);
  useEffect(() => setText(initial), [initial]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (q) navigate(searchPath({ q }));
  };
  const id = compact ? 'q-compact' : 'q-main';
  return (
    <form className={compact ? 'search compact' : 'search'} role="search" onSubmit={submit}>
      <label className="sr-only" htmlFor={id}>Search businesses, places and products</label>
      <input
        id={id} type="search" value={text} maxLength={100} autoComplete="off"
        placeholder={compact ? 'Search' : 'Search a business, a dish, a place or a landmark'}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit">Search</button>
    </form>
  );
}
