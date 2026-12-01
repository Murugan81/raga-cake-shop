// Booking time rules (CLAUDE.md section 4). Pure functions: no DB, no clock —
// callers pass `now`, settings and stock, so every rule is unit-testable.
// Cake types, weights, hours and open days all come from settings (config/shop.config.json).
import { addDays, fromMinutes, isDateStr, isTimeStr, istDate, istMinutes, istMoment, toMinutes } from './time.js';
import { CUSTOM_TYPE, DAY_CODES } from './shop-config.js';

export { CUSTOM_TYPE };

export const READY = {
  IN_SHOP: 'IN_SHOP',     // ready in ~in_shop_ready_minutes
  LONG_PREP: 'LONG_PREP', // long_prep_hours, or next open day
  CUSTOM: 'CUSTOM',       // at least custom_min_hours
};

const DAY_NAMES = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };

/** Hand-over slots for one day: open, open+slot, ... up to close - slot (cake handed over before closing). */
function hours(s) {
  const open = toMinutes(s.open_time);
  const close = toMinutes(s.close_time);
  return { open, close, step: s.slot_minutes, lastSlot: close - s.slot_minutes };
}

export const dayCode = (dateStr) => DAY_CODES[new Date(`${dateStr}T00:00:00Z`).getUTCDay()];
export const isOpenDay = (dateStr, s) => s.open_days.includes(dayCode(dateStr));

/** First open date on or after dateStr. */
export function nextOpenDate(dateStr, s) {
  for (let i = 0; i < 7; i++) {
    const d = addDays(dateStr, i);
    if (isOpenDay(d, s)) return d;
  }
  throw new Error('No open days configured');
}

export function daySlots(s) {
  const { open, lastSlot, step } = hours(s);
  const out = [];
  for (let t = open; t <= lastSlot; t += step) out.push(fromMinutes(t));
  return out;
}

/** Orders placed outside opening hours (or on a closed day) count from the next opening time. */
export function effectiveStart(now, s) {
  const { open, close } = hours(s);
  const date = istDate(now);
  const min = istMinutes(now);
  if (isOpenDay(date, s)) {
    if (min < open) return istMoment(date, open);
    if (min < close) return now;
  }
  return istMoment(nextOpenDate(addDays(date, 1), s), open);
}

/** First hand-over slot at or after `moment`; rolls to the next open day if past the last slot. */
export function firstSlotAtOrAfter(moment, s) {
  const { open, lastSlot, step } = hours(s);
  const date = istDate(moment);
  const min = istMinutes(moment);
  if (!isOpenDay(date, s)) return { date: nextOpenDate(date, s), time: fromMinutes(open) };
  if (min <= open) return { date, time: fromMinutes(open) };
  const t = open + Math.ceil((min - open) / step) * step;
  if (t <= lastSlot) return { date, time: fromMinutes(t) };
  return { date: nextOpenDate(addDays(date, 1), s), time: fromMinutes(open) };
}

/** Is the weight allowed for this cake type? Returns an error message or null. */
export function checkWeight(type, weightKg, s) {
  if (typeof weightKg !== 'number' || !Number.isFinite(weightKg)) return 'Weight is required';
  if (type === CUSTOM_TYPE) {
    const c = s.custom_cake;
    if (weightKg < c.min_kg) return `Minimum weight for a custom cake is ${c.min_kg} kg`;
    if (weightKg > c.max_kg) return `Maximum weight for a custom cake is ${c.max_kg} kg`;
    const steps = weightKg / c.step_kg;
    if (Math.abs(steps - Math.round(steps)) > 1e-9) return `Custom cake weight must be in ${c.step_kg} kg steps`;
    return null;
  }
  const t = s.cake_types[type];
  if (!t) return 'Unknown cake type';
  if (!t.weights.includes(weightKg)) return `Allowed weights: ${t.weights.map((w) => `${w} kg`).join(', ')}`;
  return null;
}

/** Weights the shop keeps ready but only a few pieces of (admin sets the count each day). */
export const isLimitedStock = (type, weightKg, s) => !!s.cake_types[type]?.limited_stock_weights?.includes(weightKg);

/** Which rule applies. For limited-stock weights, 0 pieces left means the long-prep rule. */
export function readinessFor(type, weightKg, s, inShopStock) {
  if (type === CUSTOM_TYPE) return READY.CUSTOM;
  if (!s.cake_types[type]?.in_shop_weights.includes(weightKg)) return READY.LONG_PREP;
  if (isLimitedStock(type, weightKg, s) && !(inShopStock > 0)) return READY.LONG_PREP;
  return READY.IN_SHOP;
}

export function leadMinutes(readiness, s) {
  if (readiness === READY.IN_SHOP) return s.in_shop_ready_minutes;
  if (readiness === READY.LONG_PREP) return s.long_prep_hours * 60;
  return s.custom_min_hours * 60;
}

/** Earliest hand-over slot for an order placed at `now`. */
export function earliestSlot({ now, type, weightKg, settings: s, inShopStock = 0 }) {
  const readiness = readinessFor(type, weightKg, s, inShopStock);
  const start = effectiveStart(now, s);
  const ready = new Date(start.getTime() + leadMinutes(readiness, s) * 60_000);
  return { readiness, ...firstSlotAtOrAfter(ready, s) };
}

/** All valid slots from the earliest one up to `max_advance_days` ahead (closed days skipped). */
export function availableSlots(args) {
  const s = args.settings;
  const earliest = earliestSlot(args);
  const lastDate = addDays(istDate(args.now), s.max_advance_days);
  const slots = daySlots(s);
  const days = [];
  for (let d = earliest.date; d <= lastDate; d = addDays(d, 1)) {
    if (!isOpenDay(d, s)) continue;
    const times = d === earliest.date ? slots.filter((t) => t >= earliest.time) : slots;
    if (times.length) days.push({ date: d, slots: times });
  }
  return { earliest, last_date: lastDate, days };
}

/** Server-side check of a requested delivery date/time. Returns { ok, error?, earliest }. */
export function validateDelivery({ deliveryDate, deliveryTime, ...args }) {
  const s = args.settings;
  const weightError = checkWeight(args.type, args.weightKg, s);
  if (weightError) return { ok: false, error: weightError };

  const earliest = earliestSlot(args);
  const fail = (error) => ({ ok: false, error, earliest });

  if (!isDateStr(deliveryDate)) return fail('Delivery date is required (YYYY-MM-DD)');
  if (!isTimeStr(deliveryTime)) return fail('Delivery time is required (HH:MM)');
  if (!isOpenDay(deliveryDate, s)) return fail(`Sorry, we are closed on ${DAY_NAMES[dayCode(deliveryDate)]}. Please choose another date`);
  if (!daySlots(s).includes(deliveryTime)) {
    return fail(`Delivery time must be a ${s.slot_minutes}-minute slot between ${s.open_time} and ${fromMinutes(hours(s).lastSlot)}`);
  }
  const lastDate = addDays(istDate(args.now), s.max_advance_days);
  if (deliveryDate > lastDate) return fail(`Bookings can be made up to ${s.max_advance_days} days ahead`);
  if (`${deliveryDate} ${deliveryTime}` < `${earliest.date} ${earliest.time}`) {
    return fail(`Earliest available time for this cake is ${earliest.date} ${earliest.time}`);
  }
  return { ok: true, earliest };
}
