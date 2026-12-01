import crypto from 'node:crypto';
import { getSettings } from '../settings.js';
import { checkDeliverySlot } from '../availability.js';
import { CUSTOM_TYPE, earliestSlot, isLimitedStock } from '../booking-rules.js';
import { getInShopStock, stockDay } from '../menu.js';
import { nextSerial } from '../serial.js';
import { validateOrderInput } from './validate.js';
import { checkPhotos, removeFiles, savePhotos } from '../uploads.js';

export class OrderError extends Error {
  constructor(message, fields = {}, extra = {}) {
    super(message);
    this.fields = fields;
    this.extra = extra;
  }
}

/** Delivery charge by distance band; "order value" for the near-rate threshold = cake price. */
export function deliveryCharge(fulfilment, band, cakePrice, d) {
  if (fulfilment !== 'DELIVERY') return 0;
  if (band === 'FAR') return d.far;
  return cakePrice >= d.near_threshold ? d.near_at_or_above : d.near_below;
}

/**
 * Validate and save a new booking (status PENDING). Prices, serial, stock and
 * history are all computed here on the server, in one transaction.
 * `photos` = multer files (custom cakes only).
 */
export function createOrder(db, body, photos = [], now = new Date()) {
  const s = getSettings(db);
  const { value: v, errors } = validateOrderInput(body, { maxFlavours: s.custom_cake.max_flavours });

  if (photos.length && v.cake_type !== CUSTOM_TYPE) errors.photos = 'Photos can only be added to a custom cake';
  if (photos.length > s.custom_cake.max_photos) errors.photos = `Up to ${s.custom_cake.max_photos} photos`;
  const photoError = photos.length && !errors.photos ? checkPhotos(photos) : null;
  if (photoError) errors.photos = photoError;
  if (Object.keys(errors).length) throw new OrderError('Please check the highlighted fields', errors);

  let savedPhotos = [];
  try {
    return db.transaction(() => {
      // --- what is being ordered + timing rule (re-checked inside the transaction) ---
      const item = { type: v.cake_type, cakeId: v.cake_id, weightKg: v.weight_kg };
      const slot = checkDeliverySlot(db, item, v.delivery_date, v.delivery_time, now);
      if (!slot.ok) {
        const e = slot.error;
        const field = /cake type/i.test(e) ? 'cake_type'
          : /weight/i.test(e) ? 'weight_kg'
          : !slot.earliest ? 'cake_id'                       // cake missing / inactive / wrong type
          : /date|days ahead/i.test(e) ? 'delivery_date'
          : 'delivery_time';
        throw new OrderError(slot.error, { [field]: slot.error }, slot.earliest ? { earliest: slot.earliest } : {});
      }

      // --- price (server-side only) ---
      let cakeName, cakePrice, custom = null;
      if (v.cake_type === CUSTOM_TYPE) {
        const flavours = db
          .prepare(`SELECT id, name FROM cakes WHERE active = 1 AND id IN (${v.custom.flavour_ids.map(() => '?').join(',')})`)
          .all(...v.custom.flavour_ids);
        if (flavours.length !== v.custom.flavour_ids.length) {
          throw new OrderError('Some flavours are not available', { 'custom.flavour_ids': 'Some flavours are not available' });
        }
        const names = v.custom.flavour_ids.map((id) => flavours.find((f) => f.id === id).name);
        cakeName = `Custom cake (${names.join(' + ')})`;
        cakePrice = Math.round(v.weight_kg * s.custom_cake.price_per_kg);
        custom = { ...v.custom, flavours: names };
      } else {
        const row = db.prepare('SELECT price FROM cake_prices WHERE cake_id = ? AND weight_kg = ?').get(v.cake_id, v.weight_kg);
        if (!row) throw new OrderError('This weight is not available for this cake', { weight_kg: 'Not available for this cake' });
        cakeName = slot.cake.name;
        cakePrice = row.price;
      }
      const delivery = deliveryCharge(v.fulfilment, v.distance_band, cakePrice, s.delivery);

      // --- Limited-stock weights: take a ready piece only when the slot needs it
      //     (i.e. earlier than the long-prep rule would allow) ---
      let fromShopStock = false;
      if (isLimitedStock(v.cake_type, v.weight_kg, s)) {
        const stock = getInShopStock(db, v.cake_id, v.weight_kg, now, s);
        if (stock > 0) {
          const baked = earliestSlot({ now, type: v.cake_type, weightKg: v.weight_kg, settings: s, inShopStock: 0 });
          if (`${v.delivery_date} ${v.delivery_time}` < `${baked.date} ${baked.time}`) {
            db.prepare(
              `INSERT INTO daily_stock (cake_id, weight_kg, day, qty) VALUES (?, ?, ?, ?)
               ON CONFLICT(cake_id, weight_kg, day) DO UPDATE SET qty = qty - 1`
            ).run(v.cake_id, v.weight_kg, stockDay(now, s), stock - 1);
            fromShopStock = true;
          }
        }
      }

      // --- photos (custom only): written last so validation failures leave no files ---
      if (photos.length) {
        savedPhotos = savePhotos(photos, 'custom');
        custom.photos = savedPhotos;
      }

      const serial = nextSerial(db, now);
      const token = crypto.randomBytes(24).toString('base64url');
      const order = {
        serial,
        receipt_token: token,
        booked_at: now.toISOString(),
        occasion: v.occasion,
        occasion_other: v.occasion_other,
        cake_type: v.cake_type,
        cake_id: v.cake_id,
        cake_name: cakeName,
        weight_kg: v.weight_kg,
        from_shop_stock: fromShopStock ? 1 : 0,
        custom_details: custom && JSON.stringify(custom),
        customer_name: v.customer_name,
        mobile: v.mobile,
        delivery_date: v.delivery_date,
        delivery_time: v.delivery_time,
        fulfilment: v.fulfilment,
        address: v.address,
        landmark: v.landmark || null,
        distance_band: v.distance_band,
        message_on_cake: v.message_on_cake || null,
        remarks: v.remarks || null,
        cake_price: cakePrice,
        delivery_charge: delivery,
        est_total: cakePrice + delivery,
      };
      const cols = Object.keys(order);
      const { lastInsertRowid: id } = db
        .prepare(`INSERT INTO orders (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`)
        .run(order);
      db.prepare("INSERT INTO order_history (order_id, at, actor, action, changes) VALUES (?, ?, 'CUSTOMER', 'CREATED', ?)")
        .run(id, now.toISOString(), JSON.stringify({ status: [null, 'PENDING'], from_shop_stock: fromShopStock }));

      return publicOrder({ ...order, id, status: 'PENDING', custom_details: custom }, s);
    })();
  } catch (err) {
    removeFiles(savedPhotos); // DB rolled back -> don't leave orphan photos
    throw err;
  }
}

/** What the customer sees after booking (no internal ids, token only inside the receipt link). */
export function publicOrder(o, s) {
  const custom = typeof o.custom_details === 'string' ? JSON.parse(o.custom_details) : o.custom_details;
  return {
    serial: o.serial,
    status: o.status,
    booked_at: o.booked_at,
    receipt_url: `/receipt/${o.serial}?k=${o.receipt_token}`,
    occasion: o.occasion,
    occasion_other: o.occasion_other,
    cake_type: o.cake_type,
    cake_name: o.cake_name,
    weight_kg: o.weight_kg,
    custom: custom && { ...custom, photos: undefined, photo_count: custom.photos?.length ?? 0 },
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
    cake_price: o.cake_price,
    delivery_charge: o.delivery_charge,
    est_total: o.est_total,
    advance_percent: s.advance_percent,
    est_advance: Math.ceil((o.est_total * s.advance_percent) / 100),
    cancel_window_hours: s.cancel_window_hours,
    cancel_until: new Date(Date.parse(o.booked_at) + s.cancel_window_hours * 3_600_000).toISOString(),
  };
}
