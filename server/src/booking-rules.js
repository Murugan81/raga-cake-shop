// Booking time rules (CLAUDE.md section 4). Pure functions: no DB, no clock —
// callers pass `now`, settings and stock, so every rule is unit-testable.
import { addDays, fromMinutes, isDateStr, isTimeStr, istDate, istMinutes, istMoment, toMinutes } from './time.js';

export const READY = {
  IN_SHOP: 'IN_SHOP',     // ~30 min
  LONG_PREP: 'LONG_PREP', // 8 hours or next day
  CUSTOM: 'CUSTOM',       // at least 24 hours
};

/** Hand-over slots for one day: open, open+30, ... up to close - 30 (cake handed over before closing). */
function hours(s) {
  const open = toMinutes(s.open_time);
  const close = toMinutes(s.close_time);
  return { open, close, step: s.slot_minutes, lastSlot: close - s.slot_minutes };
}

export function daySlots(s) {
  const { open, lastSlot, step } = hours(s);
  const out = [];
  for (let t = open; t <= lastSlot; t += step) out.push(fromMinutes(t));
  return out;
}

/** Orders placed outside opening hours count from opening time (today if before opening, else tomorrow). */
export function effectiveStart(now, s) {
  const { open, close } = hours(s);
  const date = istDate(now);
  const min = istMinutes(now);
  if (min < open) return istMoment(date, open);
  if (min >= close) return istMoment(addDays(date, 1), open);
  return now;
}

/** First hand-over slot at or after `moment`; rolls to next day's opening if past the last slot. */
export function firstSlotAtOrAfter(moment, s) {
  const { open, lastSlot, step } = hours(s);
  const date = istDate(moment);
  const min = istMinutes(moment);
  if (min <= open) return { date, time: fromMinutes(open) };
  const t = open + Math.ceil((min - open) / step) * step;
  if (t <= lastSlot) return { date, time: fromMinutes(t) };
  return { date: addDays(date, 1), time: fromMinutes(open) };
}

/** Is the weight allowed for this cake type? Returns an error message or null. */
export function checkWeight(type, weightKg, s) {
  if (typeof weightKg !== 'number' || !Number.isFinite(weightKg)) return 'Weight is required';
  if (type === 'CUSTOM') {
    if (weightKg < s.custom_min_kg) return `Minimum weight for a custom cake is ${s.custom_min_kg} kg`;
    if (weightKg > s.custom_max_kg) return `Maximum weight for a custom cake is ${s.custom_max_kg} kg`;
    const steps = weightKg / s.custom_step_kg;
    if (Math.abs(steps - Math.round(steps)) > 1e-9) return `Custom cake weight must be in ${s.custom_step_kg} kg steps`;
    return null;
  }
  const allowed = s.weights[type];
  if (!allowed) return 'Unknown cake type';
  if (!allowed.includes(weightKg)) return `Allowed weights: ${allowed.map((w) => `${w} kg`).join(', ')}`;
  return null;
}

/**
 * Which rule applies. `inShopStock` matters only for weights the shop keeps ready
 * but in limited stock (Signature 1/2 kg): when it is 0, the 8-hour rule applies.
 */
export function readinessFor(type, weightKg, s, inShopStock) {
  if (type === 'CUSTOM') return READY.CUSTOM;
  if (!s.in_shop_weights[type]?.includes(weightKg)) return READY.LONG_PREP;
  if (type === 'SIGNATURE' && !(inShopStock > 0)) return READY.LONG_PREP;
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

/** All valid slots from the earliest one up to `max_advance_days` ahead. */
export function availableSlots(args) {
  const s = args.settings;
  const earliest = earliestSlot(args);
  const lastDate = addDays(istDate(args.now), s.max_advance_days);
  const slots = daySlots(s);
  const days = [];
  for (let d = earliest.date; d <= lastDate; d = addDays(d, 1)) {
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
