import type { HomeData } from '../api';
import { CategoryTile, ListingCard, Message, UpdateCard } from '../components/Cards';
import { Collage } from '../components/Collage';
import { HeroSlider } from '../components/HeroSlider';
import { SearchBox } from '../components/SearchBox';
import { useApi, useTitle } from '../hooks';

export function Home() {
  useTitle('SaloneX | Discover businesses and places in Sierra Leone');
  const { data, error, loading } = useApi<HomeData>('/api/home');
  const now = Math.floor(Date.now() / 1000);
  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">Sierra Leone, close at hand</p>
            <h1>Find the places and people that make your day</h1>
            <p className="lead">Restaurants, getaways, shops and fashion, with the phone number, the landmark and the directions.</p>
            <SearchBox />
          </div>
          {data?.banners?.length ? <HeroSlider banners={data.banners} /> : <Collage />}
        </div>
      </section>

      <div className="wrap">
        {error && <Message title="We could not load SaloneX">{error.message}</Message>}
        {loading && <p className="muted pad" aria-live="polite">Loading…</p>}
        {data && (
          <>
            <section aria-labelledby="cats">
              <h2 id="cats">Browse by category</h2>
              <div className="tiles">{data.categories.map((c) => <CategoryTile key={c.id} {...c} />)}</div>
            </section>

            <section aria-labelledby="fresh">
              <h2 id="fresh">New and recently updated</h2>
              {data.recent.length
                ? <div className="grid">{data.recent.map((b) => <ListingCard key={b.id} item={b} />)}</div>
                : <Message title="The first listings are on their way">Businesses will appear here once they have been reviewed.</Message>}
            </section>

            {data.updates.length > 0 && (
              <section aria-labelledby="news">
                <h2 id="news">Latest from businesses</h2>
                <div className="updates">{data.updates.map((u) => <UpdateCard key={u.id} post={u} now={now} />)}</div>
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}
