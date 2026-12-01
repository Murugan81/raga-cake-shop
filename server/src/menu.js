import { getSettings } from './settings.js';
import { effectiveStart, readinessFor } from './booking-rules.js';
import { istDate } from './time.js';

/** The shop day whose stock applies: today, or the next opening day for out-of-hours bookings. */
export function stockDay(now, settings) {
  return istDate(effectiveStart(now, settings));
}

/** Signature 1/2 kg pieces in the shop on that day (admin's count, else the default setting). */
export function getInShopStock(db, cakeId, now = new Date(), settings = getSettings(db)) {
  const row = db.prepare('SELECT qty FROM daily_stock WHERE cake_id = ? AND day = ?').get(cakeId, stockDay(now, settings));
  return row ? row.qty : settings.signature_half_default_stock;
}

/** Active menu for customers: cakes with prices, allowed weights, custom-cake rate. */
export function getPublicMenu(db, now = new Date()) {
  const s = getSettings(db);
  const cakes = db
    .prepare(
      `SELECT id, name, type, description, included, eggless, photo, photo_is_stock
       FROM cakes WHERE active = 1 ORDER BY type, sort_order, name`
    )
    .all();
  const prices = db
    .prepare(
      `SELECT p.cake_id, p.weight_kg, p.price FROM cake_prices p
       JOIN cakes c ON c.id = p.cake_id WHERE c.active = 1 ORDER BY p.weight_kg`
    )
    .all();

  const byCake = new Map(cakes.map((c) => [c.id, { ...c, eggless: !!c.eggless, photo_is_stock: !!c.photo_is_stock, prices: [] }]));
  for (const p of prices) {
    // Only offer weights currently allowed for that cake type
    const cake = byCake.get(p.cake_id);
    if (!s.weights[cake.type].includes(p.weight_kg)) continue;
    const limited = cake.type === 'SIGNATURE' && s.in_shop_weights.SIGNATURE.includes(p.weight_kg);
    const stock = limited ? getInShopStock(db, cake.id, now, s) : undefined;
    cake.prices.push({
      weight_kg: p.weight_kg,
      price: p.price,
      ready: readinessFor(cake.type, p.weight_kg, s, stock), // badge: IN_SHOP | LONG_PREP
      ...(limited && { in_shop_stock: stock }),
    });
  }

  return {
    weights: s.weights,
    cakes: [...byCake.values()],
    custom: {
      price_per_kg: s.custom_price_per_kg, min_kg: s.custom_min_kg, max_kg: s.custom_max_kg, step_kg: s.custom_step_kg,
    },
    timing: {
      open_time: s.open_time, close_time: s.close_time, slot_minutes: s.slot_minutes,
      in_shop_ready_minutes: s.in_shop_ready_minutes, long_prep_hours: s.long_prep_hours, custom_min_hours: s.custom_min_hours,
    },
  };
}
