import { lazy, Suspense, useEffect, useState } from 'react';
import { ApiError, track, type Listing as ListingData } from '../api';
import { Message, UpdateCard } from '../components/Cards';
import { Photo } from '../components/Photo';
import { formatPrice, hoursByDay, mediaUrl, OPEN_LABEL, VERIFICATION_LABEL } from '../format';
import { useApi, useTitle } from '../hooks';
import { Link } from '../nav';
import { useSession } from '../session';
import { searchPath } from '../router';
import { ReportDialog } from '../components/ReportDialog';
import { ClaimDialog } from '../components/ClaimDialog';
import { NotFound } from './NotFound';

const MapView = lazy(() => import('../components/MapView'));

const CONTACT_LABEL: Record<string, string> = {
  phone: 'Call', whatsapp: 'WhatsApp', email: 'Email', website: 'Website', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok',
};

function Gallery({ photos, name }: { photos: string[]; name: string }) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [photos]);
  if (!photos.length) return <Photo id={null} alt="" className="gallery-main" />;
  return (
    <div className="gallery">
      <a href={mediaUrl(photos[index]!)} target="_blank" rel="noopener" className="gallery-link">
        <Photo id={photos[index]!} alt={`${name}, photo ${index + 1} of ${photos.length}`} eager className="gallery-main" />
      </a>
      {photos.length > 1 && (
        <div className="thumbs" role="group" aria-label="Choose a photo">
          {photos.map((id, i) => (
            <button type="button" key={id} aria-label={`Show photo ${i + 1}`} aria-pressed={i === index} onClick={() => setIndex(i)}>
              <Photo id={id} thumb alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ListingPage({ slug }: { slug: string }) {
  const [reporting, setReporting] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const { library, toggle } = useSession();
  const { data, error, loading } = useApi<ListingData>(`/api/businesses/${encodeURIComponent(slug)}`);
  useTitle(data ? `${data.name} | SaloneX` : 'SaloneX');

  // Count one view per visit to a listing.
  useEffect(() => { if (data?.id) track(data.id, 'view'); }, [data?.id]);
  // The share page the server builds for crawlers carries the name; keep the tab title in sync.

  if (error?.status === 404) return <NotFound title="This listing is not available" text="It may have been renamed, removed, or not yet reviewed." />;
  if (error) return <div className="wrap"><Message title="We could not load this listing">{error.message}</Message></div>;
  if (loading || !data) return <div className="wrap"><p className="muted pad" aria-live="polite">Loading…</p></div>;

  const primary = data.locations.find((l) => l.is_primary) ?? data.locations[0];
  const hours = hoursByDay(data.hours);
  const today = (new Date().getDay());
  const badge = VERIFICATION_LABEL[data.verification_status];
  const openLabel = OPEN_LABEL[data.open.state];
  const now = Math.floor(Date.now() / 1000);

  const mappable = data.locations.filter((l) => l.lat !== null && l.lng !== null);
  const mapPoint = (primary && primary.lat !== null && primary.lng !== null) ? primary : mappable[0];

  return (
    <article className="wrap listing">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link> <span aria-hidden="true">/</span>{' '}
        <Link to={searchPath({ category: data.category_id })}>{data.category}</Link>
      </nav>

      <div className="listing-grid">
        <div>
          <Gallery photos={data.photos} name={data.name} />
        </div>

        <div className="listing-main">
          <h1>{data.name}</h1>
          <p className="chips">
            <span className="chip">{data.category}</span>
            {badge && <span className="chip chip-ok">{badge}</span>}
            {openLabel && <span className={`chip chip-${data.open.state}`}>{openLabel}</span>}
          </p>
          <p className="desc">{data.description}</p>

          <div className="actions">
            <button type="button" className="btn" aria-pressed={library.follows.has(data.id)} onClick={() => void toggle('follows', data.id, `/b/${data.slug}`)}>
              {library.follows.has(data.id) ? 'Following' : 'Follow'}
            </button>
            <button type="button" className="btn" aria-pressed={library.saved.has(data.id)} onClick={() => void toggle('saved', data.id, `/b/${data.slug}`)}>
              {library.saved.has(data.id) ? 'Saved' : 'Save'}
            </button>
          </div>

          {data.contacts.length > 0 && (
            <div className="actions">
              {data.contacts.filter((c) => c.href).map((c) => (
                <a
                  key={`${c.kind}-${c.value}`} className={c.kind === 'phone' || c.kind === 'whatsapp' ? 'btn btn-primary' : 'btn'}
                  href={c.href!} rel="noopener nofollow" target={c.kind === 'phone' || c.kind === 'email' ? undefined : '_blank'}
                  onClick={() => { if (c.kind === 'phone') track(data.id, 'call'); if (c.kind === 'whatsapp') track(data.id, 'whatsapp'); }}
                >
                  {CONTACT_LABEL[c.kind] ?? c.kind}{c.kind === 'phone' ? ` ${c.value}` : ''}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="detail-grid">
        <section aria-labelledby="where">
          <h2 id="where">Where to find it</h2>
          {data.locations.length === 0 && <p className="muted">The exact location has not been added yet.</p>}
          {data.locations.map((l) => (
            <div key={l.id} className="place">
              {l.branch_label && <h3>{l.branch_label}</h3>}
              <p>{[l.address_text, l.area].filter(Boolean).join(', ')}</p>
              {l.landmark && <p className="muted">Landmark: {l.landmark}</p>}
              {l.directionsUrl && (
                <a className="btn" href={l.directionsUrl} target="_blank" rel="noopener" onClick={() => track(data.id, 'directions')}>Get directions</a>
              )}
            </div>
          ))}
          {mapPoint && mapPoint.lat !== null && mapPoint.lng !== null && (
            <Suspense fallback={<div className="map-frame"><div className="map" /></div>}>
              <MapView lat={mapPoint.lat} lng={mapPoint.lng} name={data.name} />
            </Suspense>
          )}
        </section>

        <section aria-labelledby="hours">
          <h2 id="hours">Opening hours</h2>
          {hours ? (
            <table className="hours">
              <tbody>
                {hours.map((d) => (
                  <tr key={d.day} className={d.day === today ? 'today' : undefined}>
                    <th scope="row">{d.name}</th>
                    <td>{d.ranges.length ? d.ranges.join(', ') : 'Closed'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted">Opening hours have not been added yet. Please call ahead.</p>}
        </section>
      </div>

      {data.items.length > 0 && (
        <section aria-labelledby="menu">
          <h2 id="menu">What they offer</h2>
          <ul className="items">
            {data.items.map((it, i) => {
              const price = formatPrice(it.price_minor, it.currency);
              return (
                <li key={`${it.name}-${i}`} className={it.is_available ? undefined : 'unavailable'}>
                  <div><strong>{it.name}</strong>{it.description && <p className="muted">{it.description}</p>}</div>
                  <div className="price">{price ?? ''}{!it.is_available && <span className="small"> Not available</span>}</div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {data.updates.length > 0 && (
        <section aria-labelledby="posts">
          <h2 id="posts">News from {data.name}</h2>
          <div className="updates">{data.updates.map((u) => <UpdateCard key={u.id} post={u} now={now} />)}</div>
        </section>
      )}

      {(data.attributes as { source?: { urls: string[] } }).source && (
        <p className="notice small">
          This listing was put together from public information and has not been confirmed by the owner, so call ahead to check details.
          {' '}{(data.attributes as { source: { urls: string[] } }).source.urls.slice(0, 2).map((u, i) => <a key={u} href={u} rel="noopener nofollow" target="_blank">{i ? ', ' : 'Source: '}{new URL(u).hostname.replace(/^www\./, '')}</a>)}
        </p>
      )}
      <p className="small">
        <button type="button" className="link" onClick={() => setReporting(true)}>Report a problem with this listing</button>
        {data.verification_status !== 'verified' && <> · <button type="button" className="link" onClick={() => setClaiming(true)}>Own or manage this business? Claim it</button></>}
      </p>
      <ClaimDialog businessId={data.id} name={data.name} open={claiming} onClose={() => setClaiming(false)} />
      <ReportDialog businessId={data.id} open={reporting} onClose={() => setReporting(false)} />
      <p className="small muted">Last updated {new Date(data.updated_at * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. Details can change, so call ahead.</p>
    </article>
  );
}
