import { getSettings } from './settings.js';
import { getInShopStock } from './menu.js';
import { availableSlots, checkWeight, validateDelivery } from './booking-rules.js';

const TYPES = ['REGULAR', 'SIGNATURE', 'CUSTOM'];

/**
 * Resolve and check what the customer is ordering; returns the arguments the
 * booking rules need, or { error }. Used by the slots API and (next step) by order creation.
 */
export function resolveBookingItem(db, { type, cakeId, weightKg }, now = new Date()) {
  const settings = getSettings(db);
  if (!TYPES.includes(type)) return { error: 'Choose a cake type' };

  let cake = null;
  if (type !== 'CUSTOM') {
    if (!Number.isInteger(cakeId)) return { error: 'Choose a cake' };
    cake = db.prepare('SELECT id, name, type FROM cakes WHERE id = ? AND active = 1').get(cakeId);
    if (!cake || cake.type !== type) return { error: 'This cake is not available' };
  }
  const weightError = checkWeight(type, weightKg, settings);
  if (weightError) return { error: weightError };

  const inShopStock = cake && type === 'SIGNATURE' ? getInShopStock(db, cake.id, now, settings) : 0;
  return { cake, args: { now, type, weightKg, settings, inShopStock } };
}

export function getAvailability(db, item, now = new Date()) {
  const r = resolveBookingItem(db, item, now);
  if (r.error) return r;
  return availableSlots(r.args);
}

export function checkDeliverySlot(db, item, deliveryDate, deliveryTime, now = new Date()) {
  const r = resolveBookingItem(db, item, now);
  if (r.error) return { ok: false, error: r.error };
  return { ...validateDelivery({ ...r.args, deliveryDate, deliveryTime }), cake: r.cake };
}
