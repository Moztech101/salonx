import { useEffect, useMemo, useState } from 'react';
import { get, getReference, type Area, type Card, type Page, type Reference } from '../api';
import { ListingCard, Message } from '../components/Cards';
import { SearchBox } from '../components/SearchBox';
import { useTitle } from '../hooks';
import { navigate } from '../nav';
import { searchPath } from '../router';

const indent: Record<string, string> = { region: '', district: '  ', town: '    ', neighbourhood: '      ' };

/** Areas as a flat list in tree order (region, its districts, their towns). */
function orderedAreas(areas: Area[]): Area[] {
  const out: Area[] = [];
  const walk = (parent: string | null) => areas.filter((a) => a.parent_id === parent).forEach((a) => { out.push(a); walk(a.id); });
  walk(null);
  return out;
}

export function Search({ search }: { search: string }) {
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const q = params.get('q') ?? '', category = params.get('category') ?? '', area = params.get('area') ?? '';
  const [ref, setRef] = useState<Reference | null>(null);
  const [items, setItems] = useState<Card[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading');
  const [message, setMessage] = useState('');

  const categoryName = ref?.categories.find((c) => c.id === category)?.name;
  useTitle(q ? `“${q}” | SaloneX` : categoryName ? `${categoryName} | SaloneX` : 'Explore | SaloneX');

  useEffect(() => { void getReference().then(setRef).catch(() => undefined); }, []);

  const path = (more?: string) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (category) p.set('category', category);
    if (area) p.set('area', area);
    if (more) p.set('cursor', more);
    return `${q ? '/api/search' : '/api/businesses'}?${p.toString()}`;
  };

  useEffect(() => {
    const controller = new AbortController();
    setState('loading'); setItems([]); setCursor(null);
    get<Page>(path(), controller.signal)
      .then((page) => { setItems(page.items); setCursor(page.nextCursor ?? null); setState('done'); })
      .catch((e: Error) => { if (!controller.signal.aborted) { setMessage(e.message); setState('error'); } });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, category, area]);

  const more = () => {
    if (!cursor) return;
    setState('loading');
    get<Page>(path(cursor))
      .then((page) => { setItems((old) => [...old, ...page.items]); setCursor(page.nextCursor ?? null); setState('done'); })
      .catch((e: Error) => { setMessage(e.message); setState('error'); });
  };

  const change = (key: 'category' | 'area', value: string) =>
    navigate(searchPath({ q, category, area, [key]: value }), true);

  return (
    <div className="wrap">
      <h1 className="page-title">{q ? <>Results for “{q}”</> : categoryName ?? 'Explore Sierra Leone'}</h1>
      <SearchBox initial={q} />
      <div className="filters">
        <label>Category
          <select value={category} onChange={(e) => change('category', e.target.value)}>
            <option value="">All categories</option>
            {ref?.categories.filter((c) => c.parent_id === null).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Area
          <select value={area} onChange={(e) => change('area', e.target.value)}>
            <option value="">All of Sierra Leone</option>
            {ref && orderedAreas(ref.areas).map((a) => <option key={a.id} value={a.id}>{indent[a.kind] ?? ''}{a.name}</option>)}
          </select>
        </label>
      </div>

      <div aria-live="polite">
        {state === 'error' && <Message title="That did not work">{message}</Message>}
        {state === 'done' && items.length === 0 && (
          <Message title="Nothing found">
            {q ? 'Try fewer words, a different spelling, or a nearby area.' : 'No listings here yet. Try another category or area.'}
          </Message>
        )}
      </div>
      {items.length > 0 && <div className="grid">{items.map((b) => <ListingCard key={b.id} item={b} />)}</div>}
      {state === 'loading' && <p className="muted pad">Loading…</p>}
      {cursor && state !== 'loading' && <p className="center"><button type="button" className="btn" onClick={more}>Show more</button></p>}
    </div>
  );
}
