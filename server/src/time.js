// All shop dates/times are India time (IST), whatever the server's TZ is.
export const SHOP_TZ = 'Asia/Kolkata';

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: SHOP_TZ,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** IST calendar parts of a moment: { year:'2026', month:'12', day:'01', hour:'15', minute:'04' } */
export function istParts(date = new Date()) {
  const parts = {};
  for (const p of fmt.formatToParts(date)) if (p.type !== 'literal') parts[p.type] = p.value;
  return parts;
}

/** 'YYYY-MM-DD' in IST */
export function istDate(date = new Date()) {
  const p = istParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}
