// Dates in the shop's time zone (fixed UTC offset from /api/shop), whatever the device's zone is.
export function shopToday(offsetMinutes, now = new Date()) {
  return new Date(now.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 10);
}
export const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** All hand-over slots in a day: open, open+slot, ... close - slot. */
export function daySlots({ open_time, close_time, slot_minutes }) {
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const out = [];
  for (let m = toMin(open_time); m <= toMin(close_time) - slot_minutes; m += slot_minutes) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return out;
}

/** UTC ISO -> 'dd Mon, h:mm AM' in shop time */
export function shopDateTime(iso, offsetMinutes) {
  const d = new Date(Date.parse(iso) + offsetMinutes * 60_000);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const h = d.getUTCHours();
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
