// Shared by customer booking (create.js) and admin actions (admin-actions.js).
import crypto from 'node:crypto';
import { CUSTOM_TYPE } from '../booking-rules.js';
import { stockDay } from '../menu.js';
import { nextSerial } from '../serial.js';

export class OrderError extends Error {
  /** status = HTTP status for the API (400 bad input, 404 not found, 409 not allowed in this state) */
  constructor(message, fields = {}, extra = {}, status = 400) {
    super(message);
    this.fields = fields;
    this.extra = extra;
    this.status = status;
  }
}

export const parseJson = (s) => (s ? JSON.parse(s) : null);

/** Delivery charge by distance band; "order value" for the near-rate threshold = cake price. */
export function deliveryCharge(fulfilment, band, cakePrice, d) {
  if (fulfilment !== 'DELIVERY') return 0;
  if (band === 'FAR') return d.far;
  return cakePrice >= d.near_threshold ? d.near_at_or_above : d.near_below;
}

/**
 * Name + price of what is ordered (server-side only). `v` = validated input,
 * `cake` = the menu cake row (null for custom). Returns { cakeName, cakePrice, custom }.
 */
export function priceItem(db, s, v, cake) {
  if (v.cake_type === CUSTOM_TYPE) {
    const ids = v.custom.flavour_ids;
    const flavours = db.prepare(`SELECT id, name FROM cakes WHERE active = 1 AND id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    if (flavours.length !== ids.length) {
      throw new OrderError('Some flavours are not available', { 'custom.flavour_ids': 'Some flavours are not available' });
    }
    const names = ids.map((id) => flavours.find((f) => f.id === id).name);
    return {
      cakeName: `Custom cake (${names.join(' + ')})`,
      cakePrice: Math.round(v.weight_kg * s.custom_cake.price_per_kg),
      custom: { ...v.custom, flavours: names },
    };
  }
  const row = db.prepare('SELECT price FROM cake_prices WHERE cake_id = ? AND weight_kg = ?').get(v.cake_id, v.weight_kg);
  if (!row) throw new OrderError('This weight is not available for this cake', { weight_kg: 'Not available for this cake' });
  return { cakeName: cake.name, cakePrice: row.price, custom: null };
}

export function addHistory(db, orderId, now, actor, action, changes) {
  db.prepare('INSERT INTO order_history (order_id, at, actor, action, changes) VALUES (?, ?, ?, ?, ?)')
    .run(orderId, now.toISOString(), actor, action, changes ? JSON.stringify(changes) : null);
}

/** Insert a new order row with a fresh serial + receipt token. Returns the full row. */
export function insertOrder(db, fields, now) {
  const row = {
    serial: nextSerial(db, now),
    receipt_token: crypto.randomBytes(24).toString('base64url'),
    booked_at: now.toISOString(),
    ...fields,
  };
  const cols = Object.keys(row);
  const { lastInsertRowid } = db
    .prepare(`INSERT INTO orders (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`)
    .run(row);
  return db.prepare('SELECT * FROM orders WHERE id = ?').get(lastInsertRowid);
}

/** Give back the shop-stock piece an order took (on cancel / rebook / cake change). */
export function returnStockPiece(db, o, s) {
  if (!o.from_shop_stock || !o.cake_id) return false;
  db.prepare(
    `INSERT INTO daily_stock (cake_id, weight_kg, day, qty) VALUES (?, ?, ?, 1)
     ON CONFLICT(cake_id, weight_kg, day) DO UPDATE SET qty = qty + 1`
  ).run(o.cake_id, o.weight_kg, stockDay(new Date(o.booked_at), s));
  return true;
}

/** DB row -> the same shape a customer sends, so admin edits re-use the booking validation. */
export function orderToInput(o) {
  const c = parseJson(o.custom_details);
  return {
    occasion: o.occasion,
    occasion_other: o.occasion_other,
    cake_type: o.cake_type,
    cake_id: o.cake_id,
    weight_kg: o.weight_kg,
    custom: c && { flavour_ids: c.flavour_ids, design: c.design, theme: c.theme, tiers: c.tiers, eggless: c.eggless, notes: c.notes },
    customer_name: o.customer_name,
    mobile: o.mobile,
    delivery_date: o.delivery_date,
    delivery_time: o.delivery_time,
    fulfilment: o.fulfilment,
    address: o.address,
    landmark: o.landmark,
    distance_band: o.distance_band,
    message_on_cake: o.message_on_cake,
    remarks: o.remarks,
  };
}
