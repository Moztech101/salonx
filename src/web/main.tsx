import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { initMotion } from './motion';
import './styles.css';
import { Layout } from './components/Layout';
import { useLocation } from './nav';
import { Manage } from './pages/Manage';
import { Admin } from './pages/Admin';
import { Home } from './pages/Home';
import { Me } from './pages/Me';
import { ListingPage } from './pages/Listing';
import { NotFound } from './pages/NotFound';
import { Search } from './pages/Search';
import { Suggest } from './pages/Suggest';
import { Track } from './pages/Track';
import { SessionProvider } from './session';
import { SignInDialog } from './components/SignInDialog';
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
    case 'me': page = <Me />; break;
    case 'admin': page = <Admin />; break;
    case 'manage': page = <Manage />; break;
    case 'suggest': page = <Suggest />; break;
    case 'track': page = <Track key={route.code ?? ''} code={route.code} />; break;
    default: page = <NotFound />;
  }
  return <Layout showSearch={['listing', 'notfound'].includes(route.name)}>{page}</Layout>;
}

initMotion();
createRoot(document.getElementById('root')!).render(<StrictMode><SessionProvider><App /><SignInDialog /></SessionProvider></StrictMode>);
