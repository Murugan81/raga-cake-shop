// All dates/times are the shop's local time, computed from the fixed UTC offset in
// config (locale.utc_offset_minutes, e.g. 330 = India) so the server's own TZ never
// matters. Fixed offset = for places without daylight saving. ("ist" in names = shop time.)
import { shop } from './config.js';

export const SHOP_TZ = shop.locale.timezone;
const OFFSET_MS = shop.locale.utc_offset_minutes * 60_000;
const DAY_MS = 86_400_000;

const pad = (n) => String(n).padStart(2, '0');

/** Shop-time calendar parts of a moment: { year:'2026', month:'12', day:'01', hour:'15', minute:'04' } */
export function istParts(date = new Date()) {
  const d = new Date(date.getTime() + OFFSET_MS);
  return {
    year: String(d.getUTCFullYear()),
    month: pad(d.getUTCMonth() + 1),
    day: pad(d.getUTCDate()),
    hour: pad(d.getUTCHours()),
    minute: pad(d.getUTCMinutes()),
  };
}

/** 'YYYY-MM-DD' in shop time */
export function istDate(date = new Date()) {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** Minutes since shop-time midnight, fractional (e.g. 10:00:30 -> 600.5) */
export function istMinutes(date) {
  return (((date.getTime() + OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / 60_000;
}

/** Moment for a shop-time wall-clock date + 'HH:MM' (or minutes) */
export function istMoment(dateStr, time) {
  const min = typeof time === 'number' ? time : toMinutes(time);
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) - OFFSET_MS + min * 60_000);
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
