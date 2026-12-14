import type { ReactNode } from 'react';
import type { Card, UpdatePost } from '../api';
import { timeAgo, VERIFICATION_LABEL } from '../format';
import { Link } from '../nav';
import { searchPath } from '../router';
import { CategoryArt } from './CategoryArt';
import { Photo } from './Photo';

export function ListingCard({ item }: { item: Card }) {
  const badge = VERIFICATION_LABEL[item.verification_status];
  const where = [item.area, item.landmark].filter(Boolean).join(' · ');
  return (
    <Link to={`/b/${encodeURIComponent(item.slug)}`} className="card reveal" data-tilt>
      <Photo id={item.cover_media_id} thumb alt="" cat={item.category_id} className="card-photo" />
      <div className="card-body">
        <h3>{item.name}</h3>
        {where && <p className="muted">{where}</p>}
        {badge && <p className="badge">{badge}</p>}
      </div>
    </Link>
  );
}

export function CategoryTile({ id, name }: { id: string; name: string }) {
  return (
    <Link to={searchPath({ category: id })} className="tile reveal" data-cat={id} data-tilt>
      <CategoryArt cat={id} />
      <span>{name}</span>
    </Link>
  );
}

export function UpdateCard({ post, now }: { post: UpdatePost; now: number }) {
  return (
    <Link to={`/b/${encodeURIComponent(post.slug)}`} className="update reveal">
      <p className="update-name">{post.business_name}</p>
      <p>{post.body}</p>
      <p className="muted small">{timeAgo(post.published_at, now)}</p>
    </Link>
  );
}

export function Message({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="message" role="status"><h2>{title}</h2>{children}</div>;
}
