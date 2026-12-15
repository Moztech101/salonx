import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Banner } from '../api';
import { mediaUrl } from '../format';
import { Link } from '../nav';

const src = (b: Banner) => (b.mediaId ? mediaUrl(b.mediaId) : b.imageUrl ?? '');

/**
 * The home page banner. Slides glide sideways, the picture drifts slowly (Ken Burns) and leans
 * toward the pointer for depth. It never starts on its own for people who asked for less motion,
 * and it pauses while someone is hovering, touching or focused on it.
 */
export function HeroSlider({ banners }: { banners: Banner[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const n = banners.length;
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => { if (i >= n) setI(0); }, [n, i]);
  useEffect(() => {
    if (n < 2 || paused || calm) return;
    const t = setTimeout(() => setI((x) => (x + 1) % n), 6500);
    return () => clearTimeout(t);
  }, [i, n, paused, calm]);

  const go = (to: number) => setI(((to % n) + n) % n);
  const onMove = (e: PointerEvent) => {
    if (calm || e.pointerType !== 'mouse' || !box.current) return;
    const r = box.current.getBoundingClientRect();
    box.current.style.setProperty('--px', String(((e.clientX - r.left) / r.width - 0.5).toFixed(3)));
    box.current.style.setProperty('--py', String(((e.clientY - r.top) / r.height - 0.5).toFixed(3)));
  };
  const onDown = (e: PointerEvent) => { drag.current = e.clientX; };
  const onUp = (e: PointerEvent) => {
    if (drag.current === null) return;
    const dx = e.clientX - drag.current; drag.current = null;
    if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
  };
  if (!n) return null;
  const cur = banners[i]!;

  return (
    <div className="slider" ref={box} role="region" aria-roledescription="carousel" aria-label="Featured places"
      onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="slides" style={{ transform: `translateX(${-i * 100}%)` }}>
        {banners.map((b, k) => (
          <div className={`slide${k === i ? ' on' : ''}`} key={b.id} aria-hidden={k !== i} aria-label={`${k + 1} of ${n}`}>
            <img src={src(b)} alt={b.headline || 'Featured place in Sierra Leone'} loading={k === 0 ? 'eager' : 'lazy'} draggable={false} />
          </div>
        ))}
      </div>
      <div className="slide-shade" />
      <div className="slide-copy" key={cur.id}>
        {cur.headline && <h2>{cur.headline}</h2>}
        {cur.subline && <p>{cur.subline}</p>}
        {cur.link && (cur.link.startsWith('/')
          ? <Link to={cur.link} className="btn btn-light">Explore</Link>
          : <a href={cur.link} className="btn btn-light" rel="noopener noreferrer">Explore</a>)}
      </div>
      {n > 1 && (
        <>
          <button type="button" className="slide-nav prev" aria-label="Previous picture" onClick={() => go(i - 1)}>‹</button>
          <button type="button" className="slide-nav next" aria-label="Next picture" onClick={() => go(i + 1)}>›</button>
          <div className="dots">
            {banners.map((b, k) => <button type="button" key={b.id} aria-label={`Show picture ${k + 1}`} aria-current={k === i} onClick={() => go(k)} />)}
          </div>
        </>
      )}
      {cur.credit && (
        <p className="slide-credit">{cur.creditUrl ? <a href={cur.creditUrl} rel="noopener noreferrer" target="_blank">{cur.credit}</a> : cur.credit}</p>
      )}
    </div>
  );
}
