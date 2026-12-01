import { getSettings } from './settings.js';

/** Active menu for customers: cakes with prices, allowed weights, custom-cake rate. */
export function getPublicMenu(db) {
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
    if (s.weights[cake.type].includes(p.weight_kg)) cake.prices.push({ weight_kg: p.weight_kg, price: p.price });
  }

  return {
    weights: s.weights,
    cakes: [...byCake.values()],
    custom: { price_per_kg: s.custom_price_per_kg, min_kg: s.custom_min_kg, step_kg: s.custom_step_kg },
  };
}
