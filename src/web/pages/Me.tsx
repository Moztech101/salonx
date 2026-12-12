import { useEffect, useState, type FormEvent } from 'react';
import { get, getReference, send, type Category } from '../api';
import { Message } from '../components/Cards';
import { timeAgo } from '../format';
import { useTitle } from '../hooks';
import { Link, navigate } from '../nav';
import { useSession } from '../session';

interface Profile {
  id: string; display_name: string; email: string | null; bio: string | null; followed_updates: number;
  personalisation_enabled: number; interests: string[];
}
interface Item { id: string; slug: string; name: string; created_at: number }
interface Library { follows: Item[]; saved: Item[] }
interface Notices {
  updates: { id: string; body: string; published_at: number; business_name: string; slug: string; unread: number }[];
  personal: { id: string; title: string; created_at: number; unread: number }[];
}
type Tab = 'saved' | 'following' | 'updates' | 'settings';

function BusinessList({ items, empty, onRemove }: { items: Item[]; empty: string; onRemove: (id: string) => void }) {
  if (!items.length) return <Message title={empty} />;
  return (
    <ul className="list">
      {items.map((b) => (
        <li key={b.id}>
          <Link to={`/b/${b.slug}`}>{b.name}</Link>
          <button type="button" className="link" onClick={() => onRemove(b.id)}>Remove</button>
        </li>
      ))}
    </ul>
  );
}

function Settings({ profile, categories, onSaved }: { profile: Profile; categories: Category[]; onSaved: () => void }) {
  const { signOut } = useSession();
  const [name, setName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [interests, setInterests] = useState(new Set(profile.interests));
  const [followed, setFollowed] = useState(!!profile.followed_updates);
  const [personal, setPersonal] = useState(!!profile.personalisation_enabled);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState('');

  const save = async (e: FormEvent) => {
    e.preventDefault(); setMsg(''); setError('');
    try {
      await send('PATCH', '/api/me', { displayName: name.trim() || undefined, bio: bio.trim(), interests: [...interests], followedUpdates: followed, personalisation: personal });
      setMsg('Saved.'); onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save.'); }
  };
  const reset = async () => {
    setMsg(''); setError('');
    try { await send('PATCH', '/api/me', { resetPersonalisation: true }); setMsg('Done. What we learned from your activity has been erased.'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not reset.'); }
  };
  const remove = async () => {
    try { await send('DELETE', '/api/me'); await signOut().catch(() => undefined); navigate('/'); location.reload(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not delete the account.'); }
  };
  const toggle = (id: string) => setInterests((old) => { const n = new Set(old); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="narrow">
      <form className="form" onSubmit={save}>
        <label>Name shown on SaloneX<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
        <label>About you (optional)<textarea rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
        <fieldset>
          <legend>What are you interested in?</legend>
          <div className="checks">
            {categories.map((c) => (
              <label key={c.id} className="check"><input type="checkbox" checked={interests.has(c.id)} onChange={() => toggle(c.id)} /> {c.name}</label>
            ))}
          </div>
        </fieldset>
        <label className="check"><input type="checkbox" checked={followed} onChange={(e) => setFollowed(e.target.checked)} /> Show news from businesses I follow</label>
        <label className="check"><input type="checkbox" checked={personal} onChange={(e) => setPersonal(e.target.checked)} /> Use my activity to suggest businesses I may like. Turning this off also erases what we learned.</label>
        <div aria-live="polite">{error && <p className="error">{error}</p>}{msg && <p className="notice">{msg}</p>}</div>
        <p><button type="submit" className="btn btn-primary">Save changes</button></p>
      </form>

      <h2>Your data</h2>
      <p>We keep your email only to sign you in. You can erase what we have learned from your activity at any time.</p>
      <p><button type="button" className="btn" onClick={reset}>Erase what you learned about me</button></p>

      <h2>Delete my account</h2>
      <p>This removes your email, saved places, follows and notifications and signs you out. Suggestions you made stay on the site without your name. This cannot be undone.</p>
      <label>Type DELETE to confirm<input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></label>
      <p><button type="button" className="btn" disabled={confirm !== 'DELETE'} onClick={remove}>Delete my account</button></p>
    </div>
  );
}

export function Me() {
  useTitle('My SaloneX');
  const { user, ready, openSignIn, toggle, refresh } = useSession();
  const [tab, setTab] = useState<Tab>('saved');
  const [lib, setLib] = useState<Library | null>(null);
  const [notices, setNotices] = useState<Notices | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState('');

  const loadAll = () => {
    get<Library>('/api/me/library').then(setLib).catch((e: Error) => setError(e.message));
    get<{ user: Profile }>('/api/me').then((r) => setProfile(r.user)).catch(() => undefined);
  };
  useEffect(() => {
    if (!user) return;
    loadAll();
    get<Notices>('/api/me/notifications').then(setNotices).catch(() => undefined);
    void getReference().then((r) => setCategories(r.categories.filter((c) => c.parent_id === null))).catch(() => undefined);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opening the Updates tab counts as reading them.
  useEffect(() => { if (tab === 'updates' && notices) void send('POST', '/api/me/notifications/seen').catch(() => undefined); }, [tab, notices]);

  if (!ready) return <div className="wrap"><p className="muted pad">Loading…</p></div>;
  if (!user) return <div className="wrap narrow"><Message title="Sign in to see your places"><p><button type="button" className="btn btn-primary" onClick={openSignIn}>Sign in</button></p></Message></div>;

  const remove = async (list: 'follows' | 'saved', id: string) => { await toggle(list, id, '/me'); setLib((l) => l && { ...l, [list]: l[list].filter((b) => b.id !== id) }); };
  const now = Math.floor(Date.now() / 1000);
  const unread = notices ? notices.updates.filter((u) => u.unread).length + notices.personal.filter((n) => n.unread).length : 0;

  return (
    <div className="wrap">
      <h1 className="page-title">Hello, {user.display_name}</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'saved'} onClick={() => setTab('saved')}>Saved{lib ? ` (${lib.saved.length})` : ''}</button>
        <button role="tab" aria-selected={tab === 'following'} onClick={() => setTab('following')}>Following{lib ? ` (${lib.follows.length})` : ''}</button>
        <button role="tab" aria-selected={tab === 'updates'} onClick={() => setTab('updates')}>Updates{unread ? ` (${unread} new)` : ''}</button>
        <button role="tab" aria-selected={tab === 'settings'} onClick={() => setTab('settings')}>Settings</button>
      </div>
      {error && <Message title="Could not load your lists">{error}</Message>}
      {tab === 'saved' && lib && <BusinessList items={lib.saved} empty="Nothing saved yet. Use Save on a listing." onRemove={(id) => void remove('saved', id)} />}
      {tab === 'following' && lib && <BusinessList items={lib.follows} empty="You are not following anyone yet. Use Follow on a listing." onRemove={(id) => void remove('follows', id)} />}
      {tab === 'updates' && notices && (
        notices.updates.length + notices.personal.length === 0
          ? <Message title="No updates yet">News from businesses you follow shows up here.</Message>
          : <div className="updates">
              {notices.personal.map((n) => <div key={n.id} className="update"><p>{n.title}</p><p className="muted small">{timeAgo(n.created_at, now)}</p></div>)}
              {notices.updates.map((u) => (
                <Link key={u.id} to={`/b/${u.slug}`} className="update">
                  <p className="update-name">{u.business_name}</p><p>{u.body}</p><p className="muted small">{timeAgo(u.published_at, now)}</p>
                </Link>
              ))}
            </div>
      )}
      {tab === 'settings' && profile && <Settings profile={profile} categories={categories} onSaved={() => { loadAll(); void refresh(); }} />}
    </div>
  );
}
