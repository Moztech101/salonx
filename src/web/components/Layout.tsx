import type { ReactNode } from 'react';
import { Link } from '../nav';
import { SearchBox } from './SearchBox';

export function Layout({ children, showSearch }: { children: ReactNode; showSearch: boolean }) {
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="wrap header-row">
          <Link to="/" className="logo" aria-label="SaloneX home">Salone<span>X</span></Link>
          {showSearch && <SearchBox compact />}
        </div>
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="site-footer">
        <div className="wrap">
          <p>SaloneX helps people find businesses and places across Sierra Leone.</p>
          <p className="small">Listings are suggested by the community and reviewed by moderators. Information can change, so call ahead.</p>
        </div>
      </footer>
    </>
  );
}
