import { useState } from 'react';
import { mediaUrl } from '../format';
import { CategoryArt } from './CategoryArt';

/** A photo that keeps its space while loading and falls back to a soft placeholder. */
export function Photo({ id, alt, thumb = false, eager = false, className = '', cat }: {
  id: string | null; alt: string; thumb?: boolean; eager?: boolean; className?: string; cat?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!id || failed) return <div className={`photo placeholder ${className}`} data-cat={cat} aria-hidden="true"><CategoryArt cat={cat} /></div>;
  return (
    <img
      className={`photo ${className}`} src={mediaUrl(id, thumb)} alt={alt} loading={eager ? 'eager' : 'lazy'}
      decoding="async" onError={() => setFailed(true)}
    />
  );
}
