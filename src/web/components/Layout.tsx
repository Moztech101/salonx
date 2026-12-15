import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from '../nav';
import { useSession } from '../session';
import { SearchBox } from './SearchBox';

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const ICONS = {
  home: icon('M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10'),
  explore: icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4'),
  add: icon('M12 5v14M5 12h14'),
  shop: icon('M4 9.5 5.5 4h13L20 9.5M4 9.5V20h16V9.5M4 9.5c0 1.5 1.3 2.5 2.7 2.5S9.3 11 9.3 9.5c0 1.5 1.3 2.5 2.7 2.5s2.7-1 2.7-2.5c0 1.5 1.3 2.5 2.7 2.5S20 11 20 9.5'),
  user: icon('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20c.8-3.5 3.7-5.5 7.5-5.5s6.7 2 7.5 5.5'),
  login: icon('M10 5H5v14h5M14 8l4 4-4 4M18 12H9'),
};

function Avatar({ name }: { name: string }) {
  return <span className="avatar" aria-hidden="true">{(name.trim()[0] ?? '?').toUpperCase()}</span>;
}

export function Layout({ children, showSearch }: { children: ReactNode; showSearch: boolean }) {
  const { user, ready, openSignIn, signOut } = useSession();
  const where = useLocation();
  const path = where.split('?')[0]!;
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const staff = !!user && user.role !== 'user';

  // Close the account menu when the page changes, on Escape, and on a click outside it.
  useEffect(() => { setMenu(false); }, [where]);
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    const click = (e: MouseEvent) => {
      const t = e.target as Element;
      if (t.closest('.sheet')) return; // the phone sheet closes itself, and must stay open long enough for a tap on its links
      if (menuRef.current && !menuRef.current.contains(t)) setMenu(false);
    };
    document.addEventListener('keydown', key); document.addEventListener('mousedown', click);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', click); };
  }, [menu]);

  const on = (p: string) => (p === '/' ? path === '/' : path === p || path.startsWith(p + '/'));
  const accountLinks = user && (
    <>
      <Link to="/me" role="menuitem">My SaloneX</Link>
      <Link to="/manage" role="menuitem">My business</Link>
      {staff && <Link to="/admin" role="menuitem">Moderate</Link>}
      <Link to="/track" role="menuitem">Check a suggestion</Link>
      <button type="button" role="menuitem" className="menu-out" onClick={() => { setMenu(false); void signOut(); }}>Sign out</button>
    </>
  );

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="wrap header-row">
          <Link to="/" className="logo" aria-label="SaloneX home">Salone<span>X</span></Link>
          {showSearch && <SearchBox compact />}
          <nav className="header-nav" aria-label="Main">
            <Link to="/search" className={`nav-pill${on('/search') ? ' current' : ''}`}>Explore</Link>
            <Link to="/suggest" className={`nav-pill nav-add${on('/suggest') ? ' current' : ''}`}>+ Suggest a business</Link>
            {user && <Link to="/manage" className={`nav-pill${on('/manage') ? ' current' : ''}`}>My business</Link>}
            {staff && <Link to="/admin" className={`nav-pill${on('/admin') ? ' current' : ''}`}>Moderate</Link>}
            {ready && !user && <button type="button" className="btn btn-small" onClick={openSignIn}>Sign in</button>}
          </nav>
          {user && (
            <div className="account" ref={menuRef}>
              <button type="button" className="account-btn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                <Avatar name={user.display_name} /><span className="account-name">{user.display_name}</span>
              </button>
              {menu && (
                <div className="menu" role="menu" aria-label="Account">
                  <p className="menu-who"><span><strong>{user.display_name}</strong><span>{user.email}</span></span></p>
                  {accountLinks}
                </div>
              )}
            </div>
          )}
          {ready && !user && <button type="button" className="btn btn-small mobile-signin" onClick={openSignIn}>Sign in</button>}
        </div>
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="site-footer">
        <div className="wrap">
          <p>SaloneX helps people find businesses and places across Sierra Leone.</p>
          <p className="small"><Link to="/track">Check a suggestion</Link> · Listings are suggested by the community and reviewed by moderators. Information can change, so call ahead.</p>
        </div>
      </footer>

      {/* Phone navigation: everything the desktop header has, within thumb reach. */}
      <nav className="tabbar" aria-label="Main">
        <Link to="/" className={on('/') ? 'current' : ''}>{ICONS.home}<span>Home</span></Link>
        <Link to="/search" className={on('/search') ? 'current' : ''}>{ICONS.explore}<span>Explore</span></Link>
        <Link to="/suggest" className={`tab-add${on('/suggest') ? ' current' : ''}`} aria-label="Suggest a business"><b>{ICONS.add}</b><span>Add</span></Link>
        {user
          ? <Link to="/manage" className={on('/manage') ? 'current' : ''}>{ICONS.shop}<span>Business</span></Link>
          : <button type="button" onClick={openSignIn}>{ICONS.login}<span>Sign in</span></button>}
        {user
          ? <button type="button" className={on('/me') || on('/admin') || menu ? 'current' : ''} aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)}>{ICONS.user}<span>Me</span></button>
          : <Link to="/track" className={on('/track') ? 'current' : ''}>{ICONS.user}<span>Track</span></Link>}
      </nav>
      {user && menu && (
        <div className="sheet-backdrop" onClick={() => setMenu(false)}>
          <div className="sheet" role="dialog" aria-label="Account" onClick={(e) => e.stopPropagation()}>
            <span className="sheet-grip" aria-hidden="true" />
            <p className="menu-who"><Avatar name={user.display_name} /><span><strong>{user.display_name}</strong><span>{user.email}</span></span></p>
            <div className="sheet-links" role="menu">{accountLinks}</div>
          </div>
        </div>
      )}
    </>
  );
}
