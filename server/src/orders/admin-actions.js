// Admin actions on existing orders (CLAUDE.md section 6): edit, confirm, status,
// cancel, rebook, and customer change requests. Every change is validated with the
// same rules as a new booking, done in one transaction, and logged in order_history.
// Admins may pick any delivery slot inside opening hours (the "earliest" rule is for customers).
import { getSettings } from '../settings.js';
import { resolveBookingItem } from '../availability.js';
import { CUSTOM_TYPE, daySlots } from '../booking-rules.js';
import { isDateStr, isTimeStr } from '../time.js';
import { validateOrderInput } from './validate.js';
import { receiptLink, receiptText, shopToCustomerLink } from '../messages.js';
import {
  OrderError, addHistory, deliveryCharge, insertOrder, orderToInput, parseJson, priceItem, returnStockPiece,
} from './common.js';

export const STATUSES = ['PENDING', 'CONFIRMED', 'READY', 'DELIVERED', 'CANCELLED', 'REBOOKED'];
const FINISHED = ['DELIVERED', 'CANCELLED', 'REBOOKED'];
const NEXT_STATUS = { READY: ['CONFIRMED'], DELIVERED: ['CONFIRMED', 'READY'] }; // for setStatus()

// What admins may change. Customer fields are re-validated like a booking; money fields are admin-only.
const CUSTOMER_FIELDS = ['occasion', 'occasion_other', 'cake_type', 'cake_id', 'weight_kg', 'custom', 'customer_name', 'mobile',
  'delivery_date', 'delivery_time', 'fulfilment', 'address', 'landmark', 'distance_band', 'message_on_cake', 'remarks'];
const MONEY_FIELDS = ['cake_price', 'delivery_charge', 'final_total', 'advance_amount'];
const EDITABLE = new Set([...CUSTOMER_FIELDS, ...MONEY_FIELDS, 'advance_paid', 'admin_notes']);
// Columns compared for the history log
const TRACKED = ['occasion', 'occasion_other', 'cake_type', 'cake_id', 'cake_name', 'weight_kg', 'custom_details', 'customer_name',
  'mobile', 'delivery_date', 'delivery_time', 'fulfilment', 'address', 'landmark', 'distance_band', 'message_on_cake', 'remarks',
  'cake_price', 'delivery_charge', 'est_total', 'final_total', 'advance_amount', 'advance_paid', 'admin_notes', 'from_shop_stock',
  'status', 'confirmed_at', 'cancelled_at', 'cancel_reason', 'refund_amount', 'rebooked_to'];

const notFound = () => new OrderError('Order not found', {}, {}, 404);
const notAllowed = (msg) => new OrderError(msg, {}, {}, 409);

function load(db, serial) {
  const o = typeof serial === 'string' ? db.prepare('SELECT * FROM orders WHERE serial = ?').get(serial) : null;
  if (!o) throw notFound();
  return o;
}

/**
 * Where the receipt is, judged against the latest send (a re-sent receipt starts again):
 * NOT_SENT -> SENT (shop tapped "Send receipt") -> OPENED (customer opened the link)
 * -> RECEIVED (shop marked it, e.g. after the customer replied).
 */
export function receiptState(o) {
  const sent = o.receipt_sent_at ?? '';
  if (o.receipt_received_at && o.receipt_received_at >= sent) return 'RECEIVED';
  if (!o.receipt_sent_at) return 'NOT_SENT';
  if (o.receipt_viewed_at && o.receipt_viewed_at >= sent) return 'OPENED';
  return 'SENT';
}

/** Full order for the admin panel (token only inside the receipt link). */
export function adminOrder(db, o) {
  const custom = parseJson(o.custom_details);
  const { receipt_token: token, custom_details: _c, id, ...rest } = o;
  return {
    ...rest,
    from_shop_stock: !!o.from_shop_stock,
    advance_paid: !!o.advance_paid,
    receipt_state: receiptState(o),
    balance: o.final_total == null ? null : o.final_total - (o.advance_paid ? o.advance_amount ?? 0 : 0),
    receipt_url: `/receipt/${o.serial}?k=${token}`,
    receipt_link: receiptLink(o),                        // full https link
    payment_screenshot: undefined,
    payment_screenshot_url: o.payment_screenshot ? `/api/admin/orders/${o.serial}/payment-screenshot` : null,
    receipt_text: receiptText(o, getSettings(db)),       // "Send receipt on WhatsApp" text
    whatsapp_receipt_url: shopToCustomerLink(o, getSettings(db)),
    custom: custom && {
      ...custom,
      photos: undefined,
      photo_urls: (custom.photos ?? []).map((_, i) => `/api/admin/orders/${o.serial}/photos/${i}`),
    },
    history: db
      .prepare('SELECT at, actor, action, changes FROM order_history WHERE order_id = ? ORDER BY id')
      .all(id)
      .map((h) => ({ ...h, changes: parseJson(h.changes) })),
    change_requests: db
      .prepare('SELECT id, kind, details, status, admin_note, created_at, resolved_at FROM change_requests WHERE order_id = ? ORDER BY id')
      .all(id)
      .map((c) => ({ ...c, details: parseJson(c.details) })),
  };
}

export function getAdminOrder(db, serial) {
  return adminOrder(db, load(db, serial));
}

const RECEIPT_MARKS = { SENT: 'receipt_sent_at', RECEIVED: 'receipt_received_at', NOT_RECEIVED: 'receipt_received_at' };

/** Receipt tracking: SENT (WhatsApp button tapped), RECEIVED / NOT_RECEIVED (shop marks it). Logged in the history. */
export function markReceipt(db, serial, mark, now = new Date()) {
  const col = RECEIPT_MARKS[mark];
  if (!col) throw new OrderError('Unknown receipt mark', { mark: 'Must be SENT, RECEIVED or NOT_RECEIVED' });
  const o = load(db, serial);
  const value = mark === 'NOT_RECEIVED' ? null : now.toISOString();
  db.transaction(() => {
    db.prepare(`UPDATE orders SET ${col} = ? WHERE id = ?`).run(value, o.id);
    addHistory(db, o.id, now, 'ADMIN', `RECEIPT_${mark}`, { [col]: [o[col] ?? null, value] });
  })();
  return getAdminOrder(db, serial);
}

const diffOf = (before, after) => {
  const d = {};
  for (const k of TRACKED) if (k in after && (after[k] ?? null) !== (before[k] ?? null)) d[k] = [before[k] ?? null, after[k] ?? null];
  return d;
};

function save(db, o, next, now) {
  const cols = Object.keys(next);
  if (!cols.length) return;
  db.prepare(`UPDATE orders SET ${cols.map((c) => `${c} = @${c}`).join(', ')}, updated_at = @updated_at WHERE id = @id`)
    .run({ ...next, updated_at: now.toISOString(), id: o.id });
}

/**
 * Work out the new values for an order after `changes` (not saved). Re-validates
 * the customer fields like a booking, re-prices when the cake changes, recalculates
 * delivery/total unless the admin set them. Returns { next, returnStock }.
 */
function computeChanges(db, o, changes, s) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new OrderError('Nothing to change');
  const unknown = Object.keys(changes).filter((k) => !EDITABLE.has(k));
  if (unknown.length) throw new OrderError(`These fields cannot be changed: ${unknown.join(', ')}`);

  const input = orderToInput(o);
  for (const k of CUSTOMER_FIELDS) if (k in changes) input[k] = changes[k];
  if (changes.custom && typeof changes.custom === 'object') input.custom = { ...(orderToInput(o).custom ?? {}), ...changes.custom };

  const { value: v, errors } = validateOrderInput(input, { maxFlavours: s.custom_cake.max_flavours });
  if (!isDateStr(v.delivery_date)) errors.delivery_date = 'Choose a valid date';
  else if (!isTimeStr(v.delivery_time) || !daySlots(s).includes(v.delivery_time)) {
    errors.delivery_time = `Choose a ${s.slot_minutes}-minute slot between ${s.open_time} and ${daySlots(s).at(-1)}`;
  }
  for (const k of MONEY_FIELDS) {
    if (k in changes && !(Number.isInteger(changes[k]) && changes[k] >= 0 && changes[k] <= 10_000_000)) errors[k] = 'Enter a whole amount';
  }
  if ('advance_paid' in changes && typeof changes.advance_paid !== 'boolean') errors.advance_paid = 'Must be true or false';
  const notes = changes.admin_notes;
  if (notes !== undefined && notes !== null && (typeof notes !== 'string' || notes.length > 500)) errors.admin_notes = 'Up to 500 characters';
  if (Object.keys(errors).length) throw new OrderError('Please check the highlighted fields', errors);

  // --- cake + price ---
  const oldCustom = parseJson(o.custom_details);
  const itemChanged = v.cake_type !== o.cake_type || v.cake_id !== o.cake_id || v.weight_kg !== o.weight_kg
    || (v.cake_type === CUSTOM_TYPE && JSON.stringify(v.custom.flavour_ids) !== JSON.stringify(oldCustom?.flavour_ids));
  let cakeName = o.cake_name;
  let cakePrice = o.cake_price;
  let custom = oldCustom;
  if (itemChanged) {
    const r = resolveBookingItem(db, { type: v.cake_type, cakeId: v.cake_id, weightKg: v.weight_kg });
    if (r.error) {
      const field = /cake type/i.test(r.error) ? 'cake_type' : /weight/i.test(r.error) ? 'weight_kg' : 'cake_id';
      throw new OrderError(r.error, { [field]: r.error });
    }
    ({ cakeName, cakePrice, custom } = priceItem(db, s, v, r.cake));
  } else if (v.cake_type === CUSTOM_TYPE) {
    custom = { ...v.custom, flavours: oldCustom?.flavours };
  }
  if (custom && oldCustom?.photos && v.cake_type === CUSTOM_TYPE) custom.photos = oldCustom.photos;
  if (v.cake_type !== CUSTOM_TYPE) custom = null;
  if ('cake_price' in changes) cakePrice = changes.cake_price;

  // --- delivery charge, totals, advance ---
  const deliveryChanged = v.fulfilment !== o.fulfilment || v.distance_band !== o.distance_band;
  const delivery = 'delivery_charge' in changes ? changes.delivery_charge
    : deliveryChanged || cakePrice !== o.cake_price ? deliveryCharge(v.fulfilment, v.distance_band, cakePrice, s.delivery)
      : o.delivery_charge;
  const priceChanged = cakePrice !== o.cake_price || delivery !== o.delivery_charge;
  const finalTotal = 'final_total' in changes ? changes.final_total
    : o.final_total != null && priceChanged ? cakePrice + delivery : o.final_total;
  const advance = 'advance_amount' in changes ? changes.advance_amount : o.advance_amount;
  if (advance != null && advance > (finalTotal ?? cakePrice + delivery)) {
    throw new OrderError('Advance cannot be more than the total', { advance_amount: 'More than the total' });
  }

  const returnStock = itemChanged && !!o.from_shop_stock;
  const next = {
    occasion: v.occasion,
    occasion_other: v.occasion_other,
    cake_type: v.cake_type,
    cake_id: v.cake_id,
    cake_name: cakeName,
    weight_kg: v.weight_kg,
    custom_details: custom ? JSON.stringify(custom) : null,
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
    final_total: finalTotal,
    advance_amount: advance,
    advance_paid: 'advance_paid' in changes ? (changes.advance_paid ? 1 : 0) : o.advance_paid,
    admin_notes: notes === undefined ? o.admin_notes : notes?.trim() || null,
    from_shop_stock: returnStock ? 0 : o.from_shop_stock,
  };
  return { next, returnStock };
}

/** Edit any field (PATCH). Returns the updated order. */
export function editOrder(db, serial, changes, { now = new Date(), actor = 'ADMIN', action = 'EDIT' } = {}) {
  return db.transaction(() => {
    const s = getSettings(db);
    const o = load(db, serial);
    if (FINISHED.includes(o.status)) throw notAllowed(`A ${o.status.toLowerCase()} order cannot be changed`);
    const { next, returnStock } = computeChanges(db, o, changes, s);
    const diff = diffOf(o, next);
    if (Object.keys(diff).length) {
      if (returnStock) returnStockPiece(db, o, s);
      save(db, o, next, now);
      addHistory(db, o.id, now, actor, action, diff);
    }
    return getAdminOrder(db, serial);
  })();
}

/**
 * Confirm a PENDING order: optional edits (date/time, distance band, price...), final total
 * (required for custom cakes), advance (default advance_percent of the total) and whether it is paid.
 */
export function confirmOrder(db, serial, body = {}, { now = new Date() } = {}) {
  return db.transaction(() => {
    const s = getSettings(db);
    const o = load(db, serial);
    if (o.status !== 'PENDING') throw notAllowed(`Only pending orders can be confirmed (this one is ${o.status.toLowerCase()})`);
    if (o.cake_type === CUSTOM_TYPE && body.final_total === undefined) {
      throw new OrderError('Set the final price for a custom cake', { final_total: 'Required for a custom cake' });
    }
    const { next, returnStock } = computeChanges(db, o, body, s);
    next.final_total = body.final_total ?? next.cake_price + next.delivery_charge;
    next.advance_amount = body.advance_amount ?? Math.ceil((next.final_total * s.advance_percent) / 100);
    if (next.advance_amount > next.final_total) throw new OrderError('Advance cannot be more than the total', { advance_amount: 'More than the total' });
    next.status = 'CONFIRMED';
    next.confirmed_at = now.toISOString();

    if (returnStock) returnStockPiece(db, o, s);
    save(db, o, next, now);
    addHistory(db, o.id, now, 'ADMIN', 'CONFIRMED', diffOf(o, next));
    return getAdminOrder(db, serial);
  })();
}

/** READY (from CONFIRMED) or DELIVERED (from CONFIRMED / READY). */
export function setStatus(db, serial, status, { now = new Date() } = {}) {
  return db.transaction(() => {
    const o = load(db, serial);
    if (!NEXT_STATUS[status]) throw new OrderError('Status must be READY or DELIVERED', { status: 'READY or DELIVERED' });
    if (!NEXT_STATUS[status].includes(o.status)) throw notAllowed(`Cannot mark a ${o.status.toLowerCase()} order as ${status.toLowerCase()}`);
    save(db, o, { status }, now);
    addHistory(db, o.id, now, 'ADMIN', 'STATUS', { status: [o.status, status] });
    return getAdminOrder(db, serial);
  })();
}

/**
 * Cancel. Refund rule: inside the cancel window (counted from booking to `requestedAt`,
 * i.e. when the customer asked) the paid advance is refunded; after it, nothing is.
 * The admin can override the refund amount (0..paid advance).
 */
export function cancelOrder(db, serial, { reason, refund_amount: refundOverride } = {}, { now = new Date(), requestedAt = now, actor = 'ADMIN' } = {}) {
  return db.transaction(() => {
    const s = getSettings(db);
    const o = load(db, serial);
    if (FINISHED.includes(o.status)) throw notAllowed(`A ${o.status.toLowerCase()} order cannot be cancelled`);
    if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.length > 300)) {
      throw new OrderError('Reason: up to 300 characters', { reason: 'Up to 300 characters' });
    }
    const paid = o.advance_paid ? o.advance_amount ?? 0 : 0;
    const withinWindow = new Date(requestedAt).getTime() <= Date.parse(o.booked_at) + s.cancel_window_hours * 3_600_000;
    let refund = withinWindow ? paid : 0;
    if (refundOverride !== undefined) {
      if (!Number.isInteger(refundOverride) || refundOverride < 0 || refundOverride > paid) {
        throw new OrderError(`Refund must be between 0 and ${paid}`, { refund_amount: `0 to ${paid}` });
      }
      refund = refundOverride;
    }
    const next = {
      status: 'CANCELLED',
      cancelled_at: now.toISOString(),
      cancel_reason: reason?.trim() || null,
      refund_amount: refund,
      from_shop_stock: 0,
    };
    const stockReturned = returnStockPiece(db, o, s);
    save(db, o, next, now);
    addHistory(db, o.id, now, actor, 'CANCELLED', { ...diffOf(o, next), within_window: withinWindow, stock_returned: stockReturned });
    return getAdminOrder(db, serial);
  })();
}

/**
 * Rebook: a NEW order (new serial, PENDING) copied from this one with `changes`;
 * the old order becomes REBOOKED. The advance (and whether it was paid) moves to the new order.
 */
export function rebookOrder(db, serial, changes = {}, { now = new Date(), actor = 'ADMIN' } = {}) {
  return db.transaction(() => {
    const s = getSettings(db);
    const o = load(db, serial);
    if (FINISHED.includes(o.status)) throw notAllowed(`A ${o.status.toLowerCase()} order cannot be rebooked`);
    const { next } = computeChanges(db, o, changes, s);
    const advance = 'advance_amount' in changes ? changes.advance_amount : o.advance_amount;
    const fresh = insertOrder(db, {
      ...next,
      final_total: null,
      advance_amount: advance,
      from_shop_stock: 0,
      rebooked_from: o.serial,
    }, now);
    const stockReturned = returnStockPiece(db, o, s);
    save(db, o, { status: 'REBOOKED', rebooked_to: fresh.serial, from_shop_stock: 0 }, now);
    addHistory(db, o.id, now, actor, 'REBOOKED', { status: [o.status, 'REBOOKED'], rebooked_to: [null, fresh.serial], stock_returned: stockReturned });
    addHistory(db, fresh.id, now, actor, 'CREATED', { status: [null, 'PENDING'], rebooked_from: o.serial, ...diffOf(o, next) });
    return getAdminOrder(db, fresh.serial);
  })();
}

// ---------------------------------------------------------------------------
// Customer change requests (made from "Track order"; the admin approves or rejects).
// details = { reason?, changes?: { same fields as editOrder } }

export function listChangeRequests(db, status = 'PENDING') {
  if (!['PENDING', 'APPROVED', 'REJECTED', 'ALL'].includes(status)) throw new OrderError('status must be PENDING, APPROVED, REJECTED or ALL');
  return db
    .prepare(
      `SELECT r.id, r.kind, r.details, r.status, r.admin_note, r.created_at, r.resolved_at,
              o.serial, o.customer_name, o.mobile, o.status AS order_status, o.delivery_date, o.delivery_time
       FROM change_requests r JOIN orders o ON o.id = r.order_id
       ${status === 'ALL' ? '' : 'WHERE r.status = @status'} ORDER BY r.created_at, r.id`
    )
    .all(status === 'ALL' ? {} : { status })
    .map((r) => ({ ...r, details: parseJson(r.details) }));
}

function loadRequest(db, id) {
  const r = Number.isInteger(id) ? db.prepare('SELECT * FROM change_requests WHERE id = ?').get(id) : null;
  if (!r) throw new OrderError('Request not found', {}, {}, 404);
  if (r.status !== 'PENDING') throw notAllowed(`This request was already ${r.status.toLowerCase()}`);
  return r;
}

const note = (n) => {
  if (n !== undefined && n !== null && (typeof n !== 'string' || n.length > 300)) throw new OrderError('Note: up to 300 characters', { note: 'Up to 300 characters' });
  return n?.trim() || null;
};

/** Apply the customer's request. `overrides` lets the admin adjust the changes first. */
export function approveChangeRequest(db, id, { note: adminNote, overrides } = {}, { now = new Date() } = {}) {
  return db.transaction(() => {
    const r = loadRequest(db, id);
    const n = note(adminNote);
    const serial = db.prepare('SELECT serial FROM orders WHERE id = ?').get(r.order_id).serial;
    const details = parseJson(r.details) ?? {};
    const changes = { ...(details.changes ?? {}), ...(overrides ?? {}) };
    let order;
    if (r.kind === 'CANCEL') {
      order = cancelOrder(db, serial, { reason: details.reason ?? 'Customer request' }, { now, requestedAt: r.created_at });
    } else if (r.kind === 'CHANGE') {
      order = editOrder(db, serial, changes, { now, action: 'CHANGE_REQUEST' });
    } else {
      order = rebookOrder(db, serial, changes, { now });
    }
    db.prepare("UPDATE change_requests SET status = 'APPROVED', resolved_at = ?, admin_note = ? WHERE id = ?").run(now.toISOString(), n, id);
    return getAdminOrder(db, order.serial); // re-read so the request shows as approved
  })();
}

export function rejectChangeRequest(db, id, { note: adminNote } = {}, { now = new Date() } = {}) {
  return db.transaction(() => {
    const r = loadRequest(db, id);
    db.prepare("UPDATE change_requests SET status = 'REJECTED', resolved_at = ?, admin_note = ? WHERE id = ?").run(now.toISOString(), note(adminNote), id);
    addHistory(db, r.order_id, now, 'ADMIN', 'REQUEST_REJECTED', { request_id: id, kind: r.kind });
    return getAdminOrder(db, db.prepare('SELECT serial FROM orders WHERE id = ?').get(r.order_id).serial);
  })();
}
