// Customer-facing order access (CLAUDE.md sections 6 and 8):
// - receipt by its secret link token
// - "Track / Change order" by serial + mobile, and change requests within the cancel window
import crypto from 'node:crypto';
import { shop } from '../config.js';
import { getSettings } from '../settings.js';
import { checkDeliverySlot } from '../availability.js';
import { CUSTOM_TYPE } from '../booking-rules.js';
import { normalizeMobile, validateOrderInput } from './validate.js';
import { OrderError, addHistory, orderToInput, parseJson } from './common.js';
import { orderLabels, shopChatLink } from '../messages.js';
import { checkPhotos, removeFiles, savePhotos } from '../uploads.js';

const FINISHED = ['DELIVERED', 'CANCELLED', 'REBOOKED'];
// What a customer may ask to change (not the mobile: it identifies the booking).
const CHANGEABLE = ['occasion', 'occasion_other', 'cake_type', 'cake_id', 'weight_kg', 'custom', 'customer_name',
  'delivery_date', 'delivery_time', 'fulfilment', 'address', 'landmark', 'distance_band', 'message_on_cake', 'remarks'];

const sameSecret = (a, b) =>
  crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());

const windowInfo = (o, s, now) => {
  const until = Date.parse(o.booked_at) + s.cancel_window_hours * 3_600_000;
  return { cancel_window_hours: s.cancel_window_hours, cancel_until: new Date(until).toISOString(), within_window: now.getTime() <= until };
};

function money(o, s) {
  const total = o.final_total ?? o.est_total;
  const advance = o.advance_amount ?? Math.ceil((total * s.advance_percent) / 100);
  return {
    cake_price: o.cake_price,
    delivery_charge: o.delivery_charge,
    total,
    total_is_final: o.final_total != null,
    advance,
    advance_paid: !!o.advance_paid,
    balance: total - (o.advance_paid ? advance : 0),
    refund_amount: o.refund_amount,
  };
}

/** The order behind a receipt link, or a 404 that gives no hint whether the serial exists. */
function byReceiptToken(db, serial, token) {
  const o = typeof serial === 'string' && typeof token === 'string' && token.length <= 64
    ? db.prepare('SELECT * FROM orders WHERE serial = ?').get(serial) : null;
  if (!o || !sameSecret(token, o.receipt_token)) throw new OrderError('Receipt not found', {}, {}, 404);
  return o;
}

/**
 * Receipt page data. Only with the right token. Notes when the customer opened it
 * (`track`: false for the shop's own preview), so the shop can see the receipt arrived.
 */
export function getReceipt(db, serial, token, now = new Date(), { track = true } = {}) {
  const o = byReceiptToken(db, serial, token);
  if (track) {
    // only writes when it adds information: first view, or first view after a re-send
    db.prepare(`UPDATE orders SET receipt_viewed_at = ? WHERE id = ?
                AND (receipt_viewed_at IS NULL OR receipt_viewed_at < COALESCE(receipt_sent_at, ''))`).run(now.toISOString(), o.id);
  }
  const s = getSettings(db);
  const L = orderLabels(o, s);
  const custom = parseJson(o.custom_details);
  const included = o.cake_type === CUSTOM_TYPE ? null
    : db.prepare('SELECT included FROM cakes WHERE id = ?').get(o.cake_id)?.included ?? null;
  return {
    shop: {
      name: shop.shop.name, address: shop.shop.address, phone: shop.shop.phone, whatsapp: shop.shop.whatsapp,
      hours: { open_time: s.open_time, close_time: s.close_time, open_days: s.open_days },
    },
    serial: o.serial,
    status: o.status,
    booked_at: o.booked_at,
    customer_name: o.customer_name,
    mobile: o.mobile,
    occasion: L.occasion,
    cake_name: o.cake_name,
    cake_type: L.type,
    weight_kg: o.weight_kg,
    included,
    custom: custom && { flavours: custom.flavours, design: custom.design, theme: custom.theme, tiers: custom.tiers, eggless: custom.eggless, notes: custom.notes },
    message_on_cake: o.message_on_cake,
    delivery_date: o.delivery_date,
    delivery_time: o.delivery_time,
    fulfilment: o.fulfilment,
    fulfilment_label: L.fulfilment,
    address: o.address,
    landmark: o.landmark,
    price: money(o, s),
    rules: windowInfo(o, s, now),
    rebooked_to: o.rebooked_to,
    payment_screenshot: !!o.payment_screenshot,
    whatsapp_url: shopChatLink(o.serial),
  };
}

/**
 * Customer attaches a screenshot of their UPI payment (via the receipt link).
 * Replaces an earlier screenshot. The admin then marks the advance as paid.
 */
export function savePaymentScreenshot(db, serial, token, file, now = new Date()) {
  const o = byReceiptToken(db, serial, token);
  if (['CANCELLED', 'REBOOKED'].includes(o.status)) throw new OrderError(`This booking is ${o.status.toLowerCase()}`, {}, {}, 409);
  if (!file) throw new OrderError('Choose the payment screenshot', { screenshot: 'Choose an image' });
  const bad = checkPhotos([file]);
  if (bad) throw new OrderError(bad, { screenshot: bad });
  const [saved] = savePhotos([file], 'payments');
  try {
    db.transaction(() => {
      db.prepare('UPDATE orders SET payment_screenshot = ?, updated_at = ? WHERE id = ?').run(saved, now.toISOString(), o.id);
      addHistory(db, o.id, now, 'CUSTOMER', 'PAYMENT_SCREENSHOT', { replaced: !!o.payment_screenshot });
    })();
  } catch (err) {
    removeFiles([saved]);
    throw err;
  }
  if (o.payment_screenshot) removeFiles([o.payment_screenshot]);
  return { ok: true, message: 'Thank you! We will check your payment and confirm on WhatsApp.' };
}

/** Find a booking by serial + mobile. Same "not found" for a wrong serial or a wrong mobile. */
function findForCustomer(db, serial, mobile) {
  const m = normalizeMobile(mobile);
  const sNorm = typeof serial === 'string' ? serial.trim().toUpperCase() : '';
  const o = m && sNorm.length <= 30 ? db.prepare('SELECT * FROM orders WHERE serial = ?').get(sNorm) : null;
  if (!o || !sameSecret(o.mobile, m)) {
    throw new OrderError('No booking found with this booking number and mobile number', {}, {}, 404);
  }
  return o;
}

/** "Track order" view. */
export function trackOrder(db, { serial, mobile } = {}, now = new Date()) {
  const o = findForCustomer(db, serial, mobile);
  const s = getSettings(db);
  const L = orderLabels(o, s);
  const pending = db.prepare("SELECT id, kind, created_at FROM change_requests WHERE order_id = ? AND status = 'PENDING'").get(o.id) ?? null;
  const last = db.prepare("SELECT kind, status, admin_note, resolved_at FROM change_requests WHERE order_id = ? AND status != 'PENDING' ORDER BY id DESC").get(o.id) ?? null;
  const rules = windowInfo(o, s, now);
  return {
    serial: o.serial,
    status: o.status,
    booked_at: o.booked_at,
    customer_name: o.customer_name,
    // raw values, to pre-fill the change form
    occasion_code: o.occasion,
    cake_type_code: o.cake_type,
    cake_id: o.cake_id,
    remarks: o.remarks,
    fulfilment: o.fulfilment,
    payment_screenshot: !!o.payment_screenshot,
    occasion: L.occasion,
    cake_name: o.cake_name,
    cake_type: L.type,
    weight_kg: o.weight_kg,
    delivery_date: o.delivery_date,
    delivery_time: o.delivery_time,
    fulfilment_label: L.fulfilment,
    message_on_cake: o.message_on_cake,
    price: money(o, s),
    rules,
    can_request_change: rules.within_window && !FINISHED.includes(o.status) && !pending,
    pending_request: pending,
    last_request: last,
    receipt_url: `/receipt/${o.serial}?k=${o.receipt_token}`,
    rebooked_to: o.rebooked_to,
    whatsapp_url: shopChatLink(o.serial),
  };
}

/**
 * Customer asks to CANCEL / CHANGE / REBOOK. Allowed only inside the cancel window, for
 * an open order, one pending request at a time. CHANGE / REBOOK changes are checked now
 * with the normal booking rules (incl. earliest ready time from now); the admin approves later.
 */
export function requestChange(db, { serial, mobile, kind, reason, changes } = {}, now = new Date()) {
  return db.transaction(() => {
    const o = findForCustomer(db, serial, mobile);
    const s = getSettings(db);
    const k = String(kind ?? '').toUpperCase();
    if (!['CANCEL', 'CHANGE', 'REBOOK'].includes(k)) throw new OrderError('Choose cancel, change or rebook', { kind: 'Choose one' });
    if (FINISHED.includes(o.status)) throw new OrderError(`This booking is already ${o.status.toLowerCase()}`, {}, {}, 409);
    if (!windowInfo(o, s, now).within_window) {
      throw new OrderError(
        `Online changes are only possible within ${s.cancel_window_hours} hours of booking. Please contact us on WhatsApp. Paid amounts are not refunded after this time.`,
        {}, { whatsapp_url: shopChatLink(o.serial) }, 403,
      );
    }
    if (db.prepare("SELECT 1 FROM change_requests WHERE order_id = ? AND status = 'PENDING'").get(o.id)) {
      throw new OrderError('You already have a request waiting for the shop. We will reply on WhatsApp soon.', {}, {}, 409);
    }
    if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.length > 300)) {
      throw new OrderError('Reason: up to 300 characters', { reason: 'Up to 300 characters' });
    }

    let clean = {};
    if (k !== 'CANCEL') {
      if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.keys(changes).length) {
        throw new OrderError('Tell us what to change', { changes: 'Nothing to change' });
      }
      const bad = Object.keys(changes).filter((f) => !CHANGEABLE.includes(f));
      if (bad.length) throw new OrderError(`These cannot be changed online: ${bad.join(', ')}`, { changes: bad.join(', ') });
      const input = { ...orderToInput(o), ...changes };
      if (changes.custom) input.custom = { ...(orderToInput(o).custom ?? {}), ...changes.custom };
      const { value: v, errors } = validateOrderInput(input, { maxFlavours: s.custom_cake.max_flavours });
      if (Object.keys(errors).length) throw new OrderError('Please check the highlighted fields', errors);
      const slot = checkDeliverySlot(db, { type: v.cake_type, cakeId: v.cake_id, weightKg: v.weight_kg }, v.delivery_date, v.delivery_time, now);
      if (!slot.ok) {
        const field = /weight/i.test(slot.error) ? 'weight_kg' : !slot.earliest ? 'cake_id' : /date|days ahead|closed/i.test(slot.error) ? 'delivery_date' : 'delivery_time';
        throw new OrderError(slot.error, { [field]: slot.error }, slot.earliest ? { earliest: slot.earliest } : {});
      }
      clean = Object.fromEntries(Object.keys(changes).map((f) => [f, f === 'custom' ? input.custom : v[f] ?? changes[f]]));
    }

    const details = { reason: reason?.trim() || null, ...(k === 'CANCEL' ? {} : { changes: clean }) };
    const { lastInsertRowid: id } = db
      .prepare('INSERT INTO change_requests (order_id, kind, details, created_at) VALUES (?, ?, ?, ?)')
      .run(o.id, k, JSON.stringify(details), now.toISOString());
    addHistory(db, o.id, now, 'CUSTOMER', 'REQUEST', { request_id: Number(id), kind: k, ...details });
    return {
      request_id: Number(id),
      kind: k,
      status: 'PENDING',
      message: 'Your request has been sent to the shop. We will confirm on WhatsApp shortly.',
      whatsapp_url: shopChatLink(o.serial),
    };
  })();
}
