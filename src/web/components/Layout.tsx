import type { ReactNode } from 'react';
import { Link } from '../nav';
import { useSession } from '../session';
import { SearchBox } from './SearchBox';

export function Layout({ children, showSearch }: { children: ReactNode; showSearch: boolean }) {
  const { user, ready, openSignIn, signOut } = useSession();
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="wrap header-row">
          <Link to="/" className="logo" aria-label="SaloneX home">Salone<span>X</span></Link>
          {showSearch && <SearchBox compact />}
          <nav className="header-nav" aria-label="Main">
            <Link to="/suggest">Suggest a business</Link>
            {user && <Link to="/manage">My business</Link>}
            {user && user.role !== 'user' && <Link to="/admin">Moderate</Link>}
            {ready && (user
              ? <><Link to="/me" className="who" title={user.email ?? ''}>{user.display_name}</Link><button type="button" className="link" onClick={() => void signOut()}>Sign out</button></>
              : <button type="button" className="btn btn-small" onClick={openSignIn}>Sign in</button>)}
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="site-footer">
        <div className="wrap">
          <p>SaloneX helps people find businesses and places across Sierra Leone.</p>
          <p className="small"><Link to="/track">Check a suggestion</Link> · Listings are suggested by the community and reviewed by moderators. Information can change, so call ahead.</p>
        </div>
      </footer>
    </>
  );
}
