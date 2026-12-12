// The map loads only when it scrolls into view, so listing pages stay light on slow connections.
import { useEffect, useRef, useState } from 'react';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

function loadCss(): void {
  if (document.querySelector('link[data-maplibre]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = '/assets/maplibre-gl.css'; link.dataset.maplibre = '1';
  document.head.append(link);
}

export default function MapView({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<{ resize(): void; remove(): void } | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    let cancelled = false;
    const watcher = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      watcher.disconnect();
      loadCss();
      import('maplibre-gl').then((mod) => {
        if (cancelled) return;
        // The package exposes its API both as named exports and as a default object, depending on the bundler.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const maplibre: any = (mod as any).default ?? mod;
        const map = new maplibre.Map({ container: el, style: STYLE_URL, center: [lng, lat], zoom: 15, attributionControl: { compact: true } });
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        new maplibre.Marker({ color: '#B4532A' }).setLngLat([lng, lat]).addTo(map);
        mapRef.current = map;
      }).catch(() => setFailed(true));
    }, { rootMargin: '200px' });
    watcher.observe(el);
    return () => { cancelled = true; watcher.disconnect(); mapRef.current?.remove(); mapRef.current = null; };
  }, [lat, lng]);

  useEffect(() => {
    mapRef.current?.resize();
    if (!expanded) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', close);
    document.documentElement.classList.add('no-scroll');
    return () => { window.removeEventListener('keydown', close); document.documentElement.classList.remove('no-scroll'); };
  }, [expanded]);

  if (failed) return <p className="muted">The map could not load. Use the landmark above, or tap Get directions.</p>;
  return (
    <div className={expanded ? 'map-frame expanded' : 'map-frame'}>
      <div ref={holder} className="map" role="region" aria-label={`Map showing ${name}`} />
      <button type="button" className="map-toggle" onClick={() => setExpanded(!expanded)} aria-pressed={expanded}>
        {expanded ? 'Close map' : 'View larger map'}
      </button>
      <p className="map-credit small">Map data © OpenStreetMap contributors, served by OpenFreeMap</p>
    </div>
  );
}
