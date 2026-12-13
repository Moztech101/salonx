// Small formatting helpers. No React in here, so they can be tested directly.
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export function timeAgo(then: number, now: number): string {
  const s = Math.max(0, now - then);
  if (s < 60) return 'just now';
  const units: [number, string][] = [[365 * 86400, 'year'], [30 * 86400, 'month'], [7 * 86400, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [size, name] of units) {
    const n = Math.floor(s / size);
    if (n >= 1) return `${n} ${name}${n === 1 ? '' : 's'} ago`;
  }
  return 'just now';
}

export function minutesToTime(m: number): string {
  const h = Math.floor(m / 60), min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export interface HoursRow { day_of_week: number; opens_min: number; closes_min: number }
export interface DayHours { day: number; name: string; ranges: string[] }

/** One entry per weekday, Monday first. Returns null when no hours are known at all. */
export function hoursByDay(rows: HoursRow[]): DayHours[] | null {
  if (!rows.length) return null;
  return WEEK_ORDER.map((day) => ({
    day, name: DAY_NAMES[day]!,
    ranges: rows.filter((r) => r.day_of_week === day).sort((a, b) => a.opens_min - b.opens_min)
      .map((r) => `${minutesToTime(r.opens_min)} to ${minutesToTime(r.closes_min)}`),
  }));
}

// Demo pictures (ids like demo_img3) are plain files in public/demo; everything else is served from storage.
export const mediaUrl = (id: string, thumb = false) => {
  const demo = /^demo_img(\d{1,3})$/.exec(id);
  if (demo) return `/demo/${demo[1]}${thumb ? '-thumb' : ''}.jpg`;
  return `/media/${encodeURIComponent(id)}${thumb ? '/thumb' : ''}`;
};

export const OPEN_LABEL: Record<string, string> = {
  open: 'Open now', closed: 'Closed now', by_appointment: 'By appointment',
};

export const VERIFICATION_LABEL: Record<string, string | null> = {
  verified: 'Verified owner', claim_pending: null, unclaimed: null, disputed: 'Information disputed',
};

/** SLE prices are stored in the smallest unit (cents). */
export function formatPrice(minor: number | null, currency: string): string | null {
  if (minor === null) return null;
  return `${currency} ${(minor / 100).toLocaleString('en-GB', { minimumFractionDigits: minor % 100 ? 2 : 0 })}`;
}
