// The map loads only when it scrolls into view, so listing pages stay light on slow connections.
import { useEffect, useRef, useState } from 'react';
import { getConfig } from '../api';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

/** Esri World Imagery as a plain raster layer. Needs a (public, domain-restricted) Esri API key. */
const satelliteStyle = (key: string) => ({
  version: 8 as const,
  sources: { esri: { type: 'raster' as const, tileSize: 256, maxzoom: 18,
    tiles: [`https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(key)}`],
    attribution: 'Powered by Esri. Imagery: Esri, Maxar, Earthstar Geographics' } },
  layers: [{ id: 'esri', type: 'raster' as const, source: 'esri' }],
});

function loadCss(): void {
  if (document.querySelector('link[data-maplibre]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = '/assets/maplibre-gl.css'; link.dataset.maplibre = '1';
  document.head.append(link);
}

export default function MapView({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<{ resize(): void; remove(): void; setStyle(s: unknown): void } | null>(null);
  const [satelliteKey, setSatelliteKey] = useState<string | null>(null);
  const [satellite, setSatellite] = useState(false);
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

  useEffect(() => { void getConfig().then((c) => setSatelliteKey(c.satelliteKey)).catch(() => undefined); }, []);
  useEffect(() => { if (satelliteKey) mapRef.current?.setStyle(satellite ? satelliteStyle(satelliteKey) : STYLE_URL); }, [satellite, satelliteKey]);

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
      {satelliteKey && (
        <button type="button" className="map-toggle map-toggle-right" onClick={() => setSatellite(!satellite)} aria-pressed={satellite}>
          {satellite ? 'Street map' : 'Satellite'}
        </button>
      )}
      <p className="map-credit small">{satellite ? 'Satellite imagery: Esri, Maxar, Earthstar Geographics' : 'Map data © OpenStreetMap contributors, served by OpenFreeMap'}</p>
    </div>
  );
}
