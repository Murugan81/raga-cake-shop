import { getSettings } from './settings.js';
import { effectiveStart, isLimitedStock, readinessFor } from './booking-rules.js';
import { istDate } from './time.js';

/** The shop day whose stock applies: today, or the next opening day for out-of-hours bookings. */
export function stockDay(now, settings) {
  return istDate(effectiveStart(now, settings));
}

/** Ready-made pieces of a limited-stock weight in the shop that day (admin's count, else the default). */
export function getInShopStock(db, cakeId, weightKg, now = new Date(), settings = getSettings(db)) {
  const row = db
    .prepare('SELECT qty FROM daily_stock WHERE cake_id = ? AND weight_kg = ? AND day = ?')
    .get(cakeId, weightKg, stockDay(now, settings));
  return row ? row.qty : settings.limited_stock_default;
}

/** Active menu for customers: cake types, cakes with prices + availability badges, custom-cake rules. */
export function getPublicMenu(db, now = new Date()) {
  const s = getSettings(db);
  const cakes = db
    .prepare(
      `SELECT id, name, type, description, included, eggless, is_new, photo, photo_is_stock
       FROM cakes WHERE active = 1 ORDER BY sort_order, name`
    )
    .all()
    .filter((c) => s.cake_types[c.type]); // hide cakes whose type was removed from settings
  const prices = db
    .prepare(
      `SELECT p.cake_id, p.weight_kg, p.price FROM cake_prices p
       JOIN cakes c ON c.id = p.cake_id WHERE c.active = 1 ORDER BY p.weight_kg`
    )
    .all();

  const byCake = new Map(cakes.map((c) => [c.id, { ...c, eggless: !!c.eggless, is_new: !!c.is_new, photo_is_stock: !!c.photo_is_stock, prices: [] }]));
  for (const p of prices) {
    const cake = byCake.get(p.cake_id);
    if (!cake || !s.cake_types[cake.type].weights.includes(p.weight_kg)) continue; // only currently allowed weights
    const limited = isLimitedStock(cake.type, p.weight_kg, s);
    const stock = limited ? getInShopStock(db, cake.id, p.weight_kg, now, s) : undefined;
    cake.prices.push({
      weight_kg: p.weight_kg,
      price: p.price,
      ready: readinessFor(cake.type, p.weight_kg, s, stock), // badge: IN_SHOP | LONG_PREP
      ...(limited && { in_shop_stock: stock }),
    });
  }

  const c = s.custom_cake;
  return {
    cake_types: Object.entries(s.cake_types).map(([code, t]) => ({ code, label: t.label, weights: t.weights })),
    cakes: [...byCake.values()],
    custom: {
      label: c.label, image: c.image || null, price_per_kg: c.price_per_kg, min_kg: c.min_kg, max_kg: c.max_kg, step_kg: c.step_kg,
      max_flavours: c.max_flavours, max_photos: c.max_photos, max_photo_mb: c.max_photo_mb,
    },
    timing: {
      open_time: s.open_time, close_time: s.close_time, open_days: s.open_days, slot_minutes: s.slot_minutes,
      in_shop_ready_minutes: s.in_shop_ready_minutes, long_prep_hours: s.long_prep_hours, custom_min_hours: s.custom_min_hours,
    },
  };
}
