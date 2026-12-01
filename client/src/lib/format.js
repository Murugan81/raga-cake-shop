// Display helpers. Currency symbol and number format come from the shop config (/api/shop).
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_NAMES = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

export const time12 = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const dateLong = (ymd) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

export const makeMoney = (symbol, language) => {
  const f = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
  return (n) => `${symbol}${f.format(n ?? 0)}`;
};

export const weightLabel = (kg) => (kg === 0.5 ? '½ kg' : kg === 1.5 ? '1½ kg' : `${kg} kg`);

/** ['mon',...,'sun'] -> 'Open all days' / 'Open Mon – Sat' / 'Open Mon, Wed, Fri' */
export function openDaysText(days) {
  const list = DAY_ORDER.filter((d) => days.includes(d));
  if (list.length === 7) return 'Open all days';
  const idx = list.map((d) => DAY_ORDER.indexOf(d));
  const consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (consecutive && list.length > 2) return `Open ${DAY_NAMES[list[0]]} – ${DAY_NAMES[list.at(-1)]}`;
  return `Open ${list.map((d) => DAY_NAMES[d]).join(', ')}`;
}

export const hoursText = (h) => `${time12(h.open_time)} – ${time12(h.close_time)}`;

export const durationText = (minutes) => {
  if (minutes < 60) return `${minutes} min`;
  const h = minutes / 60;
  return h === 24 ? '1 day' : h % 24 === 0 ? `${h / 24} days` : `${h} hours`;
};
