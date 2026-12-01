// All shop dates/times are India time (IST = UTC+05:30, no daylight saving),
// computed from a fixed offset so the server's own TZ never matters.
export const SHOP_TZ = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

const pad = (n) => String(n).padStart(2, '0');

/** IST calendar parts of a moment: { year:'2026', month:'12', day:'01', hour:'15', minute:'04' } */
export function istParts(date = new Date()) {
  const d = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: String(d.getUTCFullYear()),
    month: pad(d.getUTCMonth() + 1),
    day: pad(d.getUTCDate()),
    hour: pad(d.getUTCHours()),
    minute: pad(d.getUTCMinutes()),
  };
}

/** 'YYYY-MM-DD' in IST */
export function istDate(date = new Date()) {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Minutes since IST midnight, fractional (e.g. 10:00:30 -> 600.5) */
export function istMinutes(date) {
  return (((date.getTime() + IST_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / 60_000;
}

/** Moment for an IST wall-clock date + 'HH:MM' (or minutes) */
export function istMoment(dateStr, time) {
  const min = typeof time === 'number' ? time : toMinutes(time);
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) - IST_OFFSET_MS + min * 60_000);
}

export function addDays(dateStr, n) {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const fromMinutes = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

export const isDateStr = (s) =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
export const isTimeStr = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
