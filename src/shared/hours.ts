export interface HoursRow { day_of_week: number; opens_min: number; closes_min: number }
export type Presence = 'unknown' | 'open' | 'closed' | 'by_appointment';
export interface OpenState { state: Presence; source: 'owner' | 'hours' | 'none' }

/** A manual Open/Closed switch expires, so a forgotten switch cannot mislead visitors for weeks. */
export const MANUAL_TTL = 24 * 3600;

export function openState(hours: HoursRow[], presence: Presence, setAt: number | null, now: number): OpenState {
  if (presence === 'by_appointment') return { state: presence, source: 'owner' };
  if (presence !== 'unknown' && setAt !== null && now - setAt < MANUAL_TTL) return { state: presence, source: 'owner' };
  if (!hours.length) return { state: 'unknown', source: 'none' };
  const d = new Date(now * 1000); // Africa/Freetown is UTC+0 all year
  const minute = d.getUTCHours() * 60 + d.getUTCMinutes();
  const open = hours.some((h) => h.day_of_week === d.getUTCDay() && minute >= h.opens_min && minute < h.closes_min);
  return { state: open ? 'open' : 'closed', source: 'hours' };
}
