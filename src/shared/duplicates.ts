import { distanceMetres, type Point } from './geo';
import { similarity } from './text';

export interface DuplicateProbe { nameNormalized: string; categoryId?: string; phones: string[]; point?: Point }
export interface Candidate extends DuplicateProbe { id: string; name: string; source: 'listing' | 'pending' }
export interface Match {
  id: string; name: string; source: Candidate['source']; score: number;
  reasons: string[]; possibleBranch: boolean;
}

export const THRESHOLD = 0.45;

export function scoreCandidate(probe: DuplicateProbe, c: Candidate): Match {
  const reasons: string[] = [];
  const name = similarity(probe.nameNormalized, c.nameNormalized);
  let score = name * 0.5;
  if (name >= 0.6) reasons.push('similar name');

  const samePhone = probe.phones.some((p) => c.phones.includes(p));
  if (samePhone) { score += 0.5; reasons.push('same phone number'); }

  let far = false;
  if (probe.point && c.point) {
    const d = distanceMetres(probe.point, c.point);
    if (d <= 150) { score += 0.25; reasons.push('same spot'); }
    else if (d <= 1000) { score += 0.1; reasons.push('nearby'); }
    else far = true;
  }
  if (probe.categoryId && probe.categoryId === c.categoryId) score += 0.05;

  // Same name, different place and number: probably a real branch, so say so instead of blocking.
  const possibleBranch = name >= 0.8 && far && !samePhone;
  return { id: c.id, name: c.name, source: c.source, score: Math.min(1, Number(score.toFixed(3))), reasons, possibleBranch };
}

export function rankDuplicates(probe: DuplicateProbe, candidates: Candidate[], limit = 5): Match[] {
  return candidates.map((c) => scoreCandidate(probe, c))
    .filter((m) => m.score >= THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
