/**
 * The home page collage. Each tile shows /collage/1.jpg to /collage/6.jpg when those files exist
 * in public/collage, and a soft colour wash when they do not. Add six licensed photos of Sierra Leone
 * there (about 800 px wide, under 150 KB each) to bring it to life.
 */
export function Collage() {
  return (
    <div className="collage" aria-hidden="true">
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <div key={n} className={`collage-tile t${n}`} style={{ backgroundImage: `url(/collage/${n}.jpg), var(--wash-${n})` }} />
      ))}
    </div>
  );
}
