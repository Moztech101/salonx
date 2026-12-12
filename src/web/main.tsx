import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { Layout } from './components/Layout';
import { useLocation } from './nav';
import { Home } from './pages/Home';
import { ListingPage } from './pages/Listing';
import { NotFound } from './pages/NotFound';
import { Search } from './pages/Search';
import { matchRoute } from './router';

function App() {
  const location = useLocation();
  const [pathname, search = ''] = location.split(/\?(.*)/s);
  const route = matchRoute(pathname ?? '/');

  // After moving to a new page, put keyboard and screen reader focus at the top of the content.
  useEffect(() => { document.getElementById('main')?.focus({ preventScroll: true }); }, [pathname]);

  let page;
  switch (route.name) {
    case 'home': page = <Home />; break;
    case 'search': page = <Search search={search} />; break;
    case 'listing': page = <ListingPage key={route.slug} slug={route.slug} />; break;
    default: page = <NotFound />;
  }
  return <Layout showSearch={route.name !== 'home' && route.name !== 'search'}>{page}</Layout>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
